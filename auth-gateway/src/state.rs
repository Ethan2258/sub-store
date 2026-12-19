// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use tokio::sync::Semaphore;

use crate::config::{decode_b64url_lenient, Config, COOKIE_NAME};
use crate::crypto::{random_b64url, sign_session_id, verify_cookie_token};

const MAX_SESSIONS: usize = 1000;
const MAX_CHALLENGES: usize = 500;
const MAX_FAILURE_IPS: usize = 10_000;
const WINDOW_MS: u64 = 10 * 60 * 1000;
const BLOCK_DURATION_MS: u64 = 30 * 60 * 1000;
const GLOBAL_WINDOW_MS: u64 = 60 * 1000;
const GLOBAL_MAX_ATTEMPTS: u32 = 60;
const CHALLENGE_TTL_MS: u64 = 5 * 60 * 1000;
const MAX_CONCURRENT_PASSWORD_CHECKS: usize = 4;

fn default_session_version() -> u64 {
    1
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct StoredCredential {
    pub id: String,
    #[serde(rename = "publicKey")]
    pub public_key: String,
    pub counter: u32,
    #[serde(default)]
    pub transports: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersistedState {
    #[serde(rename = "sessionVersion", default = "default_session_version")]
    pub session_version: u64,
    #[serde(default)]
    pub credentials: Vec<StoredCredential>,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            session_version: 1,
            credentials: Vec::new(),
        }
    }
}

#[derive(Clone, Debug)]
struct SessionEntry {
    ip: String,
    exp: u64,
    v: u64,
}

#[derive(Clone, Debug)]
struct FailureEntry {
    count: u32,
    first: u64,
    blocked_until: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChallengeKind {
    Register,
    Authenticate,
}

#[derive(Clone, Debug)]
struct ChallengeEntry {
    kind: ChallengeKind,
    ip: String,
    expires: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RateDecision {
    pub blocked: bool,
    pub retry: u64,
}

struct MutableState {
    persisted: PersistedState,
    sessions: IndexMap<String, SessionEntry>,
    failures: HashMap<String, FailureEntry>,
    challenges: IndexMap<String, ChallengeEntry>,
    global_count: u32,
    global_expires: u64,
}

pub struct AppState {
    pub config: Config,
    pub password_sem: Arc<Semaphore>,
    inner: Mutex<MutableState>,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn load_state(path: &Path) -> Result<PersistedState, String> {
    match fs::read_to_string(path) {
        Ok(content) => {
            let mut parsed: PersistedState = serde_json::from_str(&content)
                .map_err(|e| format!("Failed to parse state file {}: {e}", path.display()))?;
            if parsed.session_version == 0 {
                parsed.session_version = 1;
            }
            Ok(parsed)
        }
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(PersistedState::default()),
        Err(err) => Err(format!(
            "Failed to read state file {}: {err}",
            path.display()
        )),
    }
}

pub fn save_state(path: &Path, state: &PersistedState) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::DirBuilderExt;
                fs::DirBuilder::new()
                    .recursive(true)
                    .mode(0o700)
                    .create(parent)
                    .map_err(|e| format!("Failed to create state directory: {e}"))?;
            }
            #[cfg(not(unix))]
            {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create state directory: {e}"))?;
            }
        }
    }

    let serialized = serde_json::to_string_pretty(state)
        .map_err(|e| format!("Failed to serialize state: {e}"))?;
    let payload = format!("{serialized}\n");

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("state.json");
    let temp_name = format!(
        "{file_name}.{}.{}.tmp",
        std::process::id(),
        random_b64url(6)
    );
    let temp_path = path.with_file_name(temp_name);

    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }

    let mut file = opts
        .open(&temp_path)
        .map_err(|e| format!("Failed to create temp state file: {e}"))?;
    if let Err(err) = file
        .write_all(payload.as_bytes())
        .and_then(|_| file.sync_all())
    {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to write temp state file: {err}"));
    }
    drop(file);

    if let Err(err) = fs::rename(&temp_path, path) {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to replace state file: {err}"));
    }
    Ok(())
}

impl AppState {
    pub fn new(config: Config) -> Result<Self, String> {
        let persisted = load_state(&config.state_file)?;
        Ok(Self {
            config,
            password_sem: Arc::new(Semaphore::new(MAX_CONCURRENT_PASSWORD_CHECKS)),
            inner: Mutex::new(MutableState {
                persisted,
                sessions: IndexMap::new(),
                failures: HashMap::new(),
                challenges: IndexMap::new(),
                global_count: 0,
                global_expires: 0,
            }),
        })
    }

    pub fn credential_count(&self) -> usize {
        self.inner.lock().unwrap().persisted.credentials.len()
    }

    pub fn credentials_snapshot(&self) -> Vec<StoredCredential> {
        self.inner.lock().unwrap().persisted.credentials.clone()
    }

    pub fn find_credential(&self, id: &str) -> Option<StoredCredential> {
        self.inner
            .lock()
            .unwrap()
            .persisted
            .credentials
            .iter()
            .find(|c| c.id == id)
            .cloned()
    }

    pub fn upsert_credential(&self, cred: StoredCredential) -> Result<(), String> {
        let mut guard = self.inner.lock().unwrap();
        let mut next = guard.persisted.clone();
        next.credentials.retain(|c| c.id != cred.id);
        next.credentials.push(cred);
        save_state(&self.config.state_file, &next)?;
        guard.persisted = next;
        Ok(())
    }

    pub fn update_credential_counter(&self, id: &str, new_counter: u32) -> Result<(), String> {
        let mut guard = self.inner.lock().unwrap();
        let mut next = guard.persisted.clone();
        if let Some(item) = next.credentials.iter_mut().find(|c| c.id == id) {
            item.counter = new_counter;
        }
        save_state(&self.config.state_file, &next)?;
        guard.persisted = next;
        Ok(())
    }

    pub fn create_session(&self, ip: &str) -> String {
        let id = random_b64url(32);
        let exp = now_secs() + self.config.session_ttl;
        let mut guard = self.inner.lock().unwrap();
        let version = guard.persisted.session_version;
        if guard.sessions.len() >= MAX_SESSIONS {
            guard.sessions.shift_remove_index(0);
        }
        guard.sessions.insert(
            id.clone(),
            SessionEntry {
                ip: ip.to_string(),
                exp,
                v: version,
            },
        );
        let sig = sign_session_id(&self.config.session_secret, &id);
        format!("{id}.{sig}")
    }

    pub fn valid_session(&self, cookie_token: Option<&str>, ip: &str) -> bool {
        let Some(token) = cookie_token else {
            return false;
        };
        let Some(payload) = verify_cookie_token(&self.config.session_secret, token) else {
            return false;
        };
        let guard = self.inner.lock().unwrap();
        let Some(data) = guard.sessions.get(payload) else {
            return false;
        };
        data.ip == ip && data.exp > now_secs() && data.v == guard.persisted.session_version
    }

    pub fn revoke_session(&self, cookie_token: Option<&str>, ip: &str) {
        let Some(token) = cookie_token else {
            return;
        };
        let Some(payload) = verify_cookie_token(&self.config.session_secret, token) else {
            return;
        };
        let mut guard = self.inner.lock().unwrap();
        let valid = guard.sessions.get(payload).is_some_and(|data| {
            data.ip == ip && data.exp > now_secs() && data.v == guard.persisted.session_version
        });
        if valid {
            guard.sessions.shift_remove(payload);
        }
    }

    pub fn session_cookie_header(&self, token: &str) -> String {
        format!(
            "{COOKIE_NAME}={token}; Path=/; Max-Age={}; HttpOnly{}; SameSite=Lax",
            self.config.session_ttl,
            self.config.cookie_secure_attr()
        )
    }

    pub fn clear_cookie_header(&self) -> String {
        format!(
            "{COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly{}; SameSite=Lax",
            self.config.cookie_secure_attr()
        )
    }

    pub fn rate_status(&self, ip: &str) -> RateDecision {
        let now = now_ms();
        let mut guard = self.inner.lock().unwrap();
        Self::rate_status_locked(&mut guard, ip, now)
    }

    fn rate_status_locked(guard: &mut MutableState, ip: &str, now: u64) -> RateDecision {
        if let Some(entry) = guard.failures.get(ip) {
            if entry.blocked_until > now {
                return RateDecision {
                    blocked: true,
                    retry: (entry.blocked_until - now).div_ceil(1000),
                };
            }
            if now.saturating_sub(entry.first) > WINDOW_MS {
                guard.failures.remove(ip);
            }
        }
        RateDecision {
            blocked: false,
            retry: 0,
        }
    }

    pub fn reserve_attempt(&self, ip: &str) -> RateDecision {
        let now = now_ms();
        let mut guard = self.inner.lock().unwrap();
        let rate = Self::rate_status_locked(&mut guard, ip, now);
        if rate.blocked {
            return rate;
        }
        if guard.global_expires <= now {
            guard.global_count = 0;
            guard.global_expires = now + GLOBAL_WINDOW_MS;
        }
        if guard.global_count >= GLOBAL_MAX_ATTEMPTS
            || (guard.failures.len() >= MAX_FAILURE_IPS && !guard.failures.contains_key(ip))
        {
            return RateDecision {
                blocked: true,
                retry: 60,
            };
        }
        guard.global_count += 1;

        let entry = match guard.failures.get_mut(ip) {
            Some(existing) if now.saturating_sub(existing.first) <= WINDOW_MS => existing,
            _ => {
                guard.failures.insert(
                    ip.to_string(),
                    FailureEntry {
                        count: 0,
                        first: now,
                        blocked_until: 0,
                    },
                );
                guard.failures.get_mut(ip).unwrap()
            }
        };
        entry.count += 1;
        if entry.count >= 5 {
            entry.blocked_until = now + BLOCK_DURATION_MS;
        }
        eprintln!(
            "AUTH_ATTEMPT ip={ip} count={} blocked={}",
            entry.count,
            entry.blocked_until > now
        );
        RateDecision {
            blocked: false,
            retry: 0,
        }
    }

    pub fn clear_failures(&self, ip: &str) {
        self.inner.lock().unwrap().failures.remove(ip);
    }

    pub fn issue_challenge(&self, kind: ChallengeKind, ip: &str, challenge: String) {
        let now = now_ms();
        let mut guard = self.inner.lock().unwrap();
        guard.challenges.retain(|_, item| item.expires >= now);
        while guard.challenges.len() > MAX_CHALLENGES {
            guard.challenges.shift_remove_index(0);
        }
        guard.challenges.insert(
            challenge,
            ChallengeEntry {
                kind,
                ip: ip.to_string(),
                expires: now + CHALLENGE_TTL_MS,
            },
        );
    }

    pub fn take_challenge(
        &self,
        kind: ChallengeKind,
        ip: &str,
        client_data_json_b64: &str,
    ) -> Option<String> {
        let raw = decode_b64url_lenient(client_data_json_b64).ok()?;
        let parsed: serde_json::Value = serde_json::from_slice(&raw).ok()?;
        let challenge = parsed.get("challenge")?.as_str()?.to_string();
        if challenge.is_empty() {
            return None;
        }

        let mut guard = self.inner.lock().unwrap();
        let matches_kind = guard
            .challenges
            .get(&challenge)
            .is_some_and(|item| item.kind == kind);
        if !matches_kind {
            return None;
        }
        let item = guard.challenges.shift_remove(&challenge)?;
        if item.ip != ip || item.expires < now_ms() {
            return None;
        }
        Some(challenge)
    }

    pub fn cleanup_expired(&self) {
        let now_m = now_ms();
        let now_s = now_secs();
        let mut guard = self.inner.lock().unwrap();
        guard.sessions.retain(|_, v| v.exp > now_s);
        guard
            .failures
            .retain(|_, v| v.first.saturating_add(WINDOW_MS).max(v.blocked_until) > now_m);
        guard.challenges.retain(|_, v| v.expires > now_m);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn test_config(state_file: PathBuf) -> Config {
        Config {
            host: "127.0.0.1".to_string(),
            port: 3102,
            origin: "http://127.0.0.1:3102".to_string(),
            rp_id: "127.0.0.1".to_string(),
            cookie_secure: false,
            session_ttl: 86_400,
            trust_proxy: true,
            state_file,
            password_salt: b"0123456789abcdef".to_vec(),
            password_hash: vec![1u8; 32],
            session_secret: vec![2u8; 32],
        }
    }

    #[test]
    fn rate_limit_blocks_after_five_attempts() {
        let path = std::env::temp_dir().join(format!("substore-rate-{}.json", random_b64url(8)));
        let state = AppState::new(test_config(path)).unwrap();
        for _ in 0..5 {
            assert!(!state.reserve_attempt("198.51.100.10").blocked);
        }
        let sixth = state.reserve_attempt("198.51.100.10");
        assert!(sixth.blocked);
        assert!(sixth.retry > 0);

        state.clear_failures("198.51.100.10");
        assert!(!state.rate_status("198.51.100.10").blocked);
    }

    #[test]
    fn state_save_and_load_roundtrip() {
        let dir = std::env::temp_dir().join(format!("substore-state-{}", random_b64url(8)));
        let path = dir.join("state.json");
        let state = AppState::new(test_config(path.clone())).unwrap();
        state
            .upsert_credential(StoredCredential {
                id: "cred-1".to_string(),
                public_key: "cose-key-b64".to_string(),
                counter: 7,
                transports: vec!["internal".to_string()],
            })
            .unwrap();

        let reloaded = load_state(&path).unwrap();
        assert_eq!(reloaded.session_version, 1);
        assert_eq!(reloaded.credentials.len(), 1);
        assert_eq!(reloaded.credentials[0].counter, 7);

        let _ = fs::remove_dir_all(dir);
    }
}
