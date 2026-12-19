// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use hmac::{Hmac, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use scrypt::{scrypt, Params};
use sha2::Sha256;
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;

/// Node.js `crypto.scrypt` 默认参数：N = 16384 (log_n = 14), r = 8, p = 1。
pub const SCRYPT_LOG_N: u8 = 14;
pub const SCRYPT_R: u32 = 8;
pub const SCRYPT_P: u32 = 1;
pub const MAX_PASSWORD_BYTES: usize = 1024;

pub fn derive_scrypt(password: &[u8], salt: &[u8], key_len: usize) -> Result<Vec<u8>, String> {
    let params =
        Params::new(SCRYPT_LOG_N, SCRYPT_R, SCRYPT_P, key_len).map_err(|e| e.to_string())?;
    let mut output = vec![0u8; key_len];
    scrypt(password, salt, &params, &mut output).map_err(|e| e.to_string())?;
    Ok(output)
}

pub fn verify_password(password: &str, salt: &[u8], expected_hash: &[u8]) -> bool {
    if password.len() > MAX_PASSWORD_BYTES {
        return false;
    }
    match derive_scrypt(password.as_bytes(), salt, expected_hash.len()) {
        Ok(candidate) => {
            candidate.len() == expected_hash.len() && bool::from(candidate.ct_eq(expected_hash))
        }
        Err(_) => false,
    }
}

pub fn random_b64url(len: usize) -> String {
    let mut bytes = vec![0u8; len];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn sign_session_id(secret: &[u8], id: &str) -> String {
    let mut mac = HmacSha256::new_from_slice(secret).expect("HMAC accepts arbitrary key length");
    mac.update(id.as_bytes());
    URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes())
}

pub fn verify_cookie_token<'a>(secret: &[u8], token: &'a str) -> Option<&'a str> {
    let mut parts = token.split('.');
    let payload = parts.next()?;
    let signature = parts.next()?;
    if parts.next().is_some() || payload.is_empty() || signature.is_empty() {
        return None;
    }
    let expected = sign_session_id(secret, payload);
    if signature.len() != expected.len() {
        return None;
    }
    if bool::from(signature.as_bytes().ct_eq(expected.as_bytes())) {
        Some(payload)
    } else {
        None
    }
}

pub fn generate_env_credentials(password: &str) -> Result<(String, String, String), String> {
    if password.is_empty() {
        return Err("Password must not be empty".to_string());
    }
    if password.len() > MAX_PASSWORD_BYTES {
        return Err("Password exceeds 1024 bytes".to_string());
    }
    let mut salt = [0u8; 16];
    let mut secret = [0u8; 32];
    OsRng.fill_bytes(&mut salt);
    OsRng.fill_bytes(&mut secret);
    let hash = derive_scrypt(password.as_bytes(), &salt, 32)?;
    Ok((
        URL_SAFE_NO_PAD.encode(salt),
        URL_SAFE_NO_PAD.encode(hash),
        URL_SAFE_NO_PAD.encode(secret),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scrypt_matches_nodejs_default_vector() {
        // 与 `node -e "crypto.scryptSync('test-pass', Buffer.from('0123456789abcdef'), 32)"` 完全一致
        let derived = derive_scrypt(b"test-pass", b"0123456789abcdef", 32).unwrap();
        let hex: String = derived.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(
            hex,
            "95e6f069b06756dfc8df9250f532df174c7531d95c6fbf73a0d17576cc654519"
        );
        assert!(verify_password("test-pass", b"0123456789abcdef", &derived));
        assert!(!verify_password(
            "wrong-pass",
            b"0123456789abcdef",
            &derived
        ));
    }

    #[test]
    fn scrypt_supports_legacy_64_byte_hash_and_rejects_oversized_password() {
        let derived_64 = derive_scrypt(b"legacy-pass", b"0123456789abcdef", 64).unwrap();
        assert_eq!(derived_64.len(), 64);
        assert!(verify_password(
            "legacy-pass",
            b"0123456789abcdef",
            &derived_64
        ));

        let too_long = "a".repeat(MAX_PASSWORD_BYTES + 1);
        assert!(!verify_password(
            &too_long,
            b"0123456789abcdef",
            &derived_64
        ));
    }

    #[test]
    fn cookie_signature_verifies_and_rejects_tampering() {
        let secret = b"0123456789abcdef0123456789abcdef";
        let id = "session_abc123";
        let sig = sign_session_id(secret, id);
        let token = format!("{id}.{sig}");
        assert_eq!(verify_cookie_token(secret, &token), Some(id));

        let tampered = format!("{id}.{sig}x");
        assert_eq!(verify_cookie_token(secret, &tampered), None);

        let extra_dot = format!("{id}.{sig}.extra");
        assert_eq!(verify_cookie_token(secret, &extra_dot), None);
        assert_eq!(verify_cookie_token(secret, ".onlysig"), None);
        assert_eq!(verify_cookie_token(secret, "onlyid."), None);
    }
}
