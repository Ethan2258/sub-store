// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{ConnectInfo, Query, Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, COOKIE, LOCATION, ORIGIN,
    REFERRER_POLICY, RETRY_AFTER, SET_COOKIE, X_CONTENT_TYPE_OPTIONS,
};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use serde::Serialize;
use serde_json::{json, Value};

use crate::config::COOKIE_NAME;
use crate::crypto::verify_password;
use crate::pages::{render_login, render_settings, safe_return, PAGE_CSP, WEBAUTHN_BROWSER_JS};
use crate::state::{AppState, ChallengeKind};
use crate::webauthn::{
    generate_authentication_options, generate_registration_options, verify_authentication,
    verify_registration, AuthenticationResponsePayload, RegistrationResponsePayload,
};

const MAX_BODY_BYTES: usize = 128 * 1024;
const BODY_READ_TIMEOUT: Duration = Duration::from_secs(15);

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/check", get(handle_check))
        .route("/login", get(handle_login_page).post(handle_login_post))
        .route("/settings", get(handle_settings_page))
        .route("/webauthn-browser.js", get(handle_webauthn_browser_js))
        .route("/client-error", post(handle_client_error))
        .route("/logout", post(handle_logout))
        .route(
            "/passkey/register/options",
            post(handle_passkey_register_options),
        )
        .route(
            "/passkey/register/verify",
            post(handle_passkey_register_verify),
        )
        .route("/passkey/auth/options", post(handle_passkey_auth_options))
        .route("/passkey/auth/verify", post(handle_passkey_auth_verify))
        .fallback(handle_not_found)
        .layer(middleware::from_fn_with_state(state.clone(), csrf_guard))
        .with_state(state)
}

fn json_response<T: Serialize>(
    status: StatusCode,
    body: &T,
    extra: &[(HeaderName, String)],
) -> Response {
    let serialized = serde_json::to_string(body).unwrap_or_else(|_| "{}".to_string());
    let mut headers = HeaderMap::new();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    for (name, val) in extra {
        if let Ok(hv) = HeaderValue::from_str(val) {
            headers.insert(name.clone(), hv);
        }
    }
    (status, headers, serialized).into_response()
}

fn html_response(status: StatusCode, html: String, extra: &[(HeaderName, String)]) -> Response {
    let mut headers = HeaderMap::new();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(CONTENT_SECURITY_POLICY, HeaderValue::from_static(PAGE_CSP));
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    for (name, val) in extra {
        if let Ok(hv) = HeaderValue::from_str(val) {
            headers.insert(name.clone(), hv);
        }
    }
    (status, headers, html).into_response()
}

fn redirect_response(location: &str, extra: &[(HeaderName, String)]) -> Response {
    let mut headers = HeaderMap::new();
    if let Ok(loc) = HeaderValue::from_str(location) {
        headers.insert(LOCATION, loc);
    }
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    for (name, val) in extra {
        if let Ok(hv) = HeaderValue::from_str(val) {
            headers.insert(name.clone(), hv);
        }
    }
    (StatusCode::SEE_OTHER, headers).into_response()
}

fn invalid_request() -> Response {
    eprintln!("AUTH_REQUEST_ERROR");
    json_response(
        StatusCode::BAD_REQUEST,
        &json!({ "error": "请求无效" }),
        &[],
    )
}

fn client_ip(
    connect_info: &ConnectInfo<SocketAddr>,
    headers: &HeaderMap,
    trust_proxy: bool,
) -> String {
    let remote = connect_info.0.ip().to_canonical();
    if trust_proxy && remote.is_loopback() {
        if let Some(raw) = headers.get("x-client-ip").and_then(|v| v.to_str().ok()) {
            let trimmed = raw.trim();
            if trimmed.parse::<IpAddr>().is_ok() {
                return trimmed.to_string();
            }
        }
    }
    remote.to_string()
}

fn session_cookie_value(headers: &HeaderMap) -> Option<String> {
    let mut found = None;
    for header_val in headers.get_all(COOKIE) {
        let Ok(raw) = header_val.to_str() else {
            continue;
        };
        for part in raw.split(';') {
            let trimmed = part.trim();
            if let Some((key, val)) = trimmed.split_once('=') {
                if key == COOKIE_NAME && !val.is_empty() {
                    found = Some(val.to_string());
                }
            }
        }
    }
    found
}

async fn read_body_limited(body: Body) -> Result<String, Response> {
    let bytes = tokio::time::timeout(
        BODY_READ_TIMEOUT,
        axum::body::to_bytes(body, MAX_BODY_BYTES),
    )
    .await
    .map_err(|_| invalid_request())?
    .map_err(|_| invalid_request())?;
    String::from_utf8(bytes.to_vec()).map_err(|_| invalid_request())
}

async fn read_json_or_form(body: Body) -> Result<Value, Response> {
    let raw = read_body_limited(body).await?;
    if raw.is_empty() {
        return Ok(json!({}));
    }
    if let Ok(val) = serde_json::from_str::<Value>(&raw) {
        return Ok(val);
    }
    if let Ok(pairs) = serde_urlencoded::from_str::<Vec<(String, String)>>(&raw) {
        let mut map = serde_json::Map::new();
        for (k, v) in pairs {
            map.insert(k, Value::String(v));
        }
        return Ok(Value::Object(map));
    }
    Err(invalid_request())
}

async fn csrf_guard(State(state): State<Arc<AppState>>, req: Request, next: Next) -> Response {
    if req.method() == Method::POST {
        let origin_mismatch = match req.headers().get(ORIGIN) {
            Some(val) => val.to_str().ok() != Some(state.config.origin.as_str()),
            None => false,
        };
        let cross_site = req
            .headers()
            .get("sec-fetch-site")
            .and_then(|v| v.to_str().ok())
            == Some("cross-site");
        if origin_mismatch || cross_site {
            return json_response(
                StatusCode::FORBIDDEN,
                &json!({ "error": "来源验证失败" }),
                &[],
            );
        }
    }
    next.run(req).await
}

async fn handle_check(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    let status = if state.valid_session(cookie.as_deref(), &ip) {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::UNAUTHORIZED
    };
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    (status, resp_headers).into_response()
}

async fn handle_login_page(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    let destination = safe_return(query.get("return").map(String::as_str));
    if state.valid_session(cookie.as_deref(), &ip) {
        return redirect_response(&destination, &[]);
    }
    let html = render_login("", &destination, "admin", state.credential_count() > 0);
    html_response(StatusCode::OK, html, &[])
}

async fn handle_settings_page(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    if !state.valid_session(cookie.as_deref(), &ip) {
        return redirect_response("/_auth/login?return=/_auth/settings", &[]);
    }
    let html = render_settings(state.credential_count());
    html_response(StatusCode::OK, html, &[])
}

async fn handle_webauthn_browser_js() -> Response {
    let mut headers = HeaderMap::new();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/javascript; charset=utf-8"),
    );
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400"),
    );
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    (StatusCode::OK, headers, WEBAUTHN_BROWSER_JS).into_response()
}

async fn handle_client_error(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    if !state.valid_session(cookie.as_deref(), &ip) {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "请先登录" }),
            &[],
        );
    }
    let parsed = match read_json_or_form(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let flow: String = parsed
        .get("flow")
        .and_then(Value::as_str)
        .unwrap_or("undefined")
        .chars()
        .take(32)
        .collect();
    let name: String = parsed
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("undefined")
        .chars()
        .take(64)
        .collect();
    eprintln!(
        "{}",
        json!({ "event": "CLIENT_ERROR", "flow": flow, "name": name })
    );
    json_response(StatusCode::OK, &json!({ "ok": true }), &[])
}

async fn handle_login_post(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let content_type = headers
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let is_form = content_type.contains("application/x-www-form-urlencoded")
        || content_type.contains("multipart/form-data");

    let (password, username, ret) = if is_form {
        let raw = match read_body_limited(body).await {
            Ok(v) => v,
            Err(resp) => return resp,
        };
        let pairs: Vec<(String, String)> = serde_urlencoded::from_str(&raw).unwrap_or_default();
        let mut pw = String::new();
        let mut user = "admin".to_string();
        let mut ret_val: Option<String> = None;
        for (k, v) in pairs {
            match k.as_str() {
                "password" => pw = v,
                "username" if !v.is_empty() => user = v,
                "return" => ret_val = Some(v),
                _ => {}
            }
        }
        (Some(pw), user, ret_val)
    } else {
        let parsed = match read_json_or_form(body).await {
            Ok(v) => v,
            Err(resp) => return resp,
        };
        let pw = parsed
            .get("password")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned);
        let user = parsed
            .get("username")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("admin")
            .to_string();
        let ret_val = parsed
            .get("return")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned);
        (pw, user, ret_val)
    };

    let destination = safe_return(ret.as_deref());
    let has_passkey = state.credential_count() > 0;
    let fail = |status: StatusCode, msg: &str, extra: &[(HeaderName, String)]| -> Response {
        if is_form {
            let html = render_login(msg, &destination, &username, has_passkey);
            html_response(status, html, extra)
        } else {
            json_response(status, &json!({ "error": msg }), extra)
        }
    };

    // 先检查并发密码计算上限（最多 4 并发），再预占 IP 尝试配额，与原 server.mjs 严格一致。
    let Ok(_permit) = state.password_sem.clone().try_acquire_owned() else {
        return fail(
            StatusCode::TOO_MANY_REQUESTS,
            "服务器繁忙，请稍后重试",
            &[(RETRY_AFTER, "1".to_string())],
        );
    };

    let rate = state.reserve_attempt(&ip);
    if rate.blocked {
        let minutes = rate.retry.div_ceil(60);
        return fail(
            StatusCode::TOO_MANY_REQUESTS,
            &format!("尝试次数过多，请在 {minutes} 分钟后重试"),
            &[(RETRY_AFTER, rate.retry.to_string())],
        );
    }

    let verified = match password {
        Some(pw) => {
            let salt = state.config.password_salt.clone();
            let hash = state.config.password_hash.clone();
            tokio::task::spawn_blocking(move || verify_password(&pw, &salt, &hash))
                .await
                .unwrap_or(false)
        }
        None => false,
    };

    if !verified {
        return fail(StatusCode::UNAUTHORIZED, "密码错误", &[]);
    }

    state.clear_failures(&ip);
    println!("AUTH_SUCCESS ip={ip} method=password");
    let token = state.create_session(&ip);
    let cookie = state.session_cookie_header(&token);
    if is_form {
        redirect_response(&destination, &[(SET_COOKIE, cookie)])
    } else {
        json_response(
            StatusCode::OK,
            &json!({ "redirect": destination }),
            &[(SET_COOKIE, cookie)],
        )
    }
}

async fn handle_logout(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    state.revoke_session(cookie.as_deref(), &ip);
    json_response(
        StatusCode::OK,
        &json!({ "ok": true }),
        &[(SET_COOKIE, state.clear_cookie_header())],
    )
}

async fn handle_passkey_register_options(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    if !state.valid_session(cookie.as_deref(), &ip) {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "请先使用管理密码登录" }),
            &[],
        );
    }
    let creds = state.credentials_snapshot();
    let options = generate_registration_options(&state.config.rp_id, &creds);
    state.issue_challenge(ChallengeKind::Register, &ip, options.challenge.clone());
    json_response(StatusCode::OK, &options, &[])
}

async fn handle_passkey_register_verify(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let cookie = session_cookie_value(&headers);
    if !state.valid_session(cookie.as_deref(), &ip) {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "请先使用管理密码登录" }),
            &[],
        );
    }
    let raw_val = match read_json_or_form(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let client_data_b64 = raw_val
        .get("response")
        .and_then(|r| r.get("clientDataJSON"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let Some(expected_challenge) =
        state.take_challenge(ChallengeKind::Register, &ip, client_data_b64)
    else {
        return json_response(
            StatusCode::BAD_REQUEST,
            &json!({ "error": "验证请求已过期，请重试" }),
            &[],
        );
    };

    let Ok(payload) = serde_json::from_value::<RegistrationResponsePayload>(raw_val) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            &json!({ "error": "通行密钥验证失败" }),
            &[],
        );
    };

    let cred = match verify_registration(
        &payload,
        &expected_challenge,
        &state.config.origin,
        &state.config.rp_id,
    ) {
        Ok(c) => c,
        Err(_) => {
            return json_response(
                StatusCode::BAD_REQUEST,
                &json!({ "error": "通行密钥验证失败" }),
                &[],
            );
        }
    };

    if state.upsert_credential(cred).is_err() {
        return invalid_request();
    }
    println!("PASSKEY_REGISTERED");
    json_response(StatusCode::OK, &json!({ "ok": true }), &[])
}

async fn handle_passkey_auth_options(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let creds = state.credentials_snapshot();
    if creds.is_empty() {
        return json_response(
            StatusCode::BAD_REQUEST,
            &json!({ "error": "尚未添加通行密钥，请先使用管理密码登录" }),
            &[],
        );
    }
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let rate = state.rate_status(&ip);
    if rate.blocked {
        return json_response(
            StatusCode::TOO_MANY_REQUESTS,
            &json!({ "error": "尝试次数过多，请稍后重试" }),
            &[(RETRY_AFTER, rate.retry.to_string())],
        );
    }
    let autofill = query.get("autofill").map(String::as_str) == Some("1");
    let options = generate_authentication_options(&state.config.rp_id, &creds, autofill);
    state.issue_challenge(ChallengeKind::Authenticate, &ip, options.challenge.clone());
    json_response(StatusCode::OK, &options, &[])
}

async fn handle_passkey_auth_verify(
    State(state): State<Arc<AppState>>,
    connect_info: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let ip = client_ip(&connect_info, &headers, state.config.trust_proxy);
    let raw_val = match read_json_or_form(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };

    let rate = state.reserve_attempt(&ip);
    if rate.blocked {
        return json_response(
            StatusCode::TOO_MANY_REQUESTS,
            &json!({ "error": "请求过于频繁" }),
            &[(RETRY_AFTER, rate.retry.to_string())],
        );
    }

    let cred_val = raw_val.get("credential").cloned().unwrap_or(Value::Null);
    let client_data_b64 = cred_val
        .get("response")
        .and_then(|r| r.get("clientDataJSON"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let Some(expected_challenge) =
        state.take_challenge(ChallengeKind::Authenticate, &ip, client_data_b64)
    else {
        return json_response(
            StatusCode::BAD_REQUEST,
            &json!({ "error": "验证请求已过期，请刷新页面后重试" }),
            &[],
        );
    };

    let cred_id = cred_val.get("id").and_then(Value::as_str).unwrap_or("");
    let Some(stored) = state.find_credential(cred_id) else {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "未识别的通行密钥" }),
            &[],
        );
    };

    let Ok(payload) = serde_json::from_value::<AuthenticationResponsePayload>(cred_val) else {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "通行密钥验证失败" }),
            &[],
        );
    };

    let new_counter = match verify_authentication(
        &payload,
        &stored,
        &expected_challenge,
        &state.config.origin,
        &state.config.rp_id,
    ) {
        Ok(c) => c,
        Err(_) => {
            return json_response(
                StatusCode::UNAUTHORIZED,
                &json!({ "error": "通行密钥验证失败" }),
                &[],
            );
        }
    };

    if state
        .update_credential_counter(&stored.id, new_counter)
        .is_err()
    {
        return invalid_request();
    }
    state.clear_failures(&ip);
    println!("AUTH_SUCCESS ip={ip} method=passkey");

    let destination = safe_return(raw_val.get("return").and_then(Value::as_str));
    let token = state.create_session(&ip);
    let cookie = state.session_cookie_header(&token);
    json_response(
        StatusCode::OK,
        &json!({ "redirect": destination }),
        &[(SET_COOKIE, cookie)],
    )
}

async fn handle_not_found() -> Response {
    json_response(StatusCode::NOT_FOUND, &json!({ "error": "Not found" }), &[])
}
