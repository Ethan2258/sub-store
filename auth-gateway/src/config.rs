// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

use std::env;
use std::path::PathBuf;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use url::Url;

pub const COOKIE_NAME: &str = "substore_admin";

#[derive(Clone, Debug)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub origin: String,
    pub rp_id: String,
    pub cookie_secure: bool,
    pub session_ttl: u64,
    pub trust_proxy: bool,
    pub state_file: PathBuf,
    pub password_salt: Vec<u8>,
    pub password_hash: Vec<u8>,
    pub session_secret: Vec<u8>,
}

/// 宽松解码 base64url（兼容可选 `=` 填充以及标准 base64 字符 `+`/`/`），与 Node.js `Buffer.from(..., 'base64url')` 对齐。
pub fn decode_b64url_lenient(input: &str) -> Result<Vec<u8>, String> {
    let trimmed = input.trim().trim_end_matches('=');
    let normalized = if trimmed.contains('+') || trimmed.contains('/') {
        trimmed.replace('+', "-").replace('/', "_")
    } else {
        trimmed.to_string()
    };
    URL_SAFE_NO_PAD
        .decode(normalized.as_bytes())
        .map_err(|e| format!("Invalid base64url value: {e}"))
}

fn required_env(name: &str) -> Result<String, String> {
    match env::var(name) {
        Ok(val) if !val.is_empty() => Ok(val),
        _ => Err(format!("Missing {name}")),
    }
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let host = env::var("HOST")
            .ok()
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "127.0.0.1".to_string());

        let port = match env::var("PORT").ok().filter(|v| !v.is_empty()) {
            Some(raw) => match raw.parse::<u16>() {
                Ok(0) => 3102,
                Ok(p) => p,
                Err(_) => return Err("Invalid PORT".to_string()),
            },
            None => 3102,
        };

        let origin_raw = required_env("ORIGIN")?;
        let parsed = Url::parse(&origin_raw).map_err(|e| format!("Invalid ORIGIN: {e}"))?;
        let origin = parsed.origin().ascii_serialization();
        if origin == "null" {
            return Err("Invalid ORIGIN".to_string());
        }

        let hostname = parsed
            .host_str()
            .ok_or_else(|| "Invalid ORIGIN host".to_string())?;
        if !origin.starts_with("https:") && !matches!(hostname, "127.0.0.1" | "localhost" | "[::1]")
        {
            return Err("HTTPS origin required".to_string());
        }

        let rp_id = env::var("RP_ID")
            .ok()
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| hostname.to_string());

        let cookie_secure = origin.starts_with("https:");

        let session_ttl = match env::var("SESSION_TTL_SECONDS")
            .ok()
            .filter(|v| !v.is_empty())
        {
            Some(raw) => raw
                .parse::<u64>()
                .map_err(|_| "Invalid SESSION_TTL_SECONDS".to_string())?,
            None => 86_400,
        };
        if !(300..=604_800).contains(&session_ttl) {
            return Err("Invalid SESSION_TTL_SECONDS".to_string());
        }

        let trust_proxy = env::var("TRUST_PROXY").ok().as_deref() == Some("true");

        let state_file = env::var("STATE_FILE")
            .ok()
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("/var/lib/substore-auth/state.json"));

        let password_salt = decode_b64url_lenient(&required_env("PASSWORD_SALT")?)?;
        let password_hash = decode_b64url_lenient(&required_env("PASSWORD_HASH")?)?;
        let session_secret = decode_b64url_lenient(&required_env("SESSION_SECRET")?)?;

        // 新哈希为 32 字节；旧版部署存在 64 字节哈希，此处保持与原网关一致的兼容范围。
        if password_salt.len() < 16
            || password_hash.len() < 32
            || password_hash.len() > 64
            || session_secret.len() < 32
        {
            return Err("Invalid authentication key length".to_string());
        }

        Ok(Self {
            host,
            port,
            origin,
            rp_id,
            cookie_secure,
            session_ttl,
            trust_proxy,
            state_file,
            password_salt,
            password_hash,
            session_secret,
        })
    }

    pub fn cookie_secure_attr(&self) -> &'static str {
        if self.cookie_secure {
            "; Secure"
        } else {
            ""
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_b64url_accepts_padded_and_unpadded() {
        let raw = b"substore-admin-test-key";
        let unpadded = URL_SAFE_NO_PAD.encode(raw);
        let padded = format!("{unpadded}==");
        assert_eq!(decode_b64url_lenient(&unpadded).unwrap(), raw);
        assert_eq!(decode_b64url_lenient(&padded).unwrap(), raw);
    }
}
