// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

use std::io::Cursor;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use ciborium::Value;
use ed25519_dalek::Verifier as _;
use rsa::pkcs1v15;
use rsa::BoxedUint;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::config::decode_b64url_lenient;
use crate::crypto::random_b64url;
use crate::state::StoredCredential;

const RP_NAME: &str = "Sub-Store";
const USER_ID_BYTES: &[u8] = b"substore-admin";
const USER_NAME: &str = "admin";
const USER_DISPLAY_NAME: &str = "Sub-Store 管理员";
const TIMEOUT_MS: u64 = 60_000;

const FLAG_UP: u8 = 0x01;
const FLAG_UV: u8 = 0x04;
const FLAG_BE: u8 = 0x08;
const FLAG_BS: u8 = 0x10;
const FLAG_AT: u8 = 0x40;
const FLAG_ED: u8 = 0x80;

#[derive(Serialize)]
pub struct RpEntity<'a> {
    pub name: &'a str,
    pub id: &'a str,
}

#[derive(Serialize)]
pub struct UserEntity<'a> {
    pub id: String,
    pub name: &'a str,
    #[serde(rename = "displayName")]
    pub display_name: &'a str,
}

#[derive(Serialize)]
pub struct PubKeyCredParam {
    pub alg: i64,
    #[serde(rename = "type")]
    pub cred_type: &'static str,
}

#[derive(Serialize)]
pub struct CredentialDescriptor {
    pub id: String,
    #[serde(rename = "type")]
    pub cred_type: &'static str,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub transports: Vec<String>,
}

#[derive(Serialize)]
pub struct AuthenticatorSelection {
    #[serde(rename = "residentKey")]
    pub resident_key: &'static str,
    #[serde(rename = "userVerification")]
    pub user_verification: &'static str,
    #[serde(rename = "requireResidentKey")]
    pub require_resident_key: bool,
}

#[derive(Serialize)]
pub struct RegistrationOptions<'a> {
    pub challenge: String,
    pub rp: RpEntity<'a>,
    pub user: UserEntity<'a>,
    #[serde(rename = "pubKeyCredParams")]
    pub pub_key_cred_params: Vec<PubKeyCredParam>,
    pub timeout: u64,
    pub attestation: &'static str,
    #[serde(rename = "excludeCredentials")]
    pub exclude_credentials: Vec<CredentialDescriptor>,
    #[serde(rename = "authenticatorSelection")]
    pub authenticator_selection: AuthenticatorSelection,
}

#[derive(Serialize)]
pub struct AuthenticationOptions<'a> {
    pub challenge: String,
    #[serde(rename = "rpId")]
    pub rp_id: &'a str,
    pub timeout: u64,
    #[serde(rename = "userVerification")]
    pub user_verification: &'static str,
    #[serde(rename = "allowCredentials", skip_serializing_if = "Option::is_none")]
    pub allow_credentials: Option<Vec<CredentialDescriptor>>,
}

#[derive(Deserialize)]
pub struct RegistrationResponsePayload {
    pub id: String,
    #[serde(rename = "rawId")]
    pub raw_id: String,
    #[serde(rename = "type")]
    pub cred_type: String,
    pub response: RegistrationInnerResponse,
}

#[derive(Deserialize)]
pub struct RegistrationInnerResponse {
    #[serde(rename = "clientDataJSON")]
    pub client_data_json: String,
    #[serde(rename = "attestationObject")]
    pub attestation_object: String,
    #[serde(default)]
    pub transports: Vec<String>,
}

#[derive(Deserialize)]
pub struct AuthenticationResponsePayload {
    pub id: String,
    #[serde(rename = "rawId")]
    pub raw_id: String,
    #[serde(rename = "type")]
    pub cred_type: String,
    pub response: AuthenticationInnerResponse,
}

#[derive(Deserialize)]
pub struct AuthenticationInnerResponse {
    #[serde(rename = "clientDataJSON")]
    pub client_data_json: String,
    #[serde(rename = "authenticatorData")]
    pub authenticator_data: String,
    pub signature: String,
}

#[derive(Deserialize)]
struct ClientData {
    #[serde(rename = "type")]
    event_type: String,
    challenge: String,
    origin: String,
    #[serde(rename = "crossOrigin", default)]
    cross_origin: Option<bool>,
}

pub enum CosePublicKey {
    Es256(p256::ecdsa::VerifyingKey),
    Ed25519(ed25519_dalek::VerifyingKey),
    Rs256(Box<pkcs1v15::VerifyingKey<Sha256>>),
}

impl CosePublicKey {
    pub fn verify(&self, message: &[u8], signature: &[u8]) -> Result<(), String> {
        match self {
            Self::Es256(vk) => {
                let sig = p256::ecdsa::Signature::from_der(signature)
                    .map_err(|_| "Invalid ECDSA DER signature".to_string())?;
                // WebAuthn 硬件认证器可能签出 high-S ECDSA 签名，需归一化后验签。
                let normalized = sig.normalize_s();
                vk.verify(message, &normalized)
                    .map_err(|_| "ECDSA verification failed".to_string())
            }
            Self::Ed25519(vk) => {
                let sig = ed25519_dalek::Signature::from_slice(signature)
                    .map_err(|_| "Invalid Ed25519 signature".to_string())?;
                vk.verify(message, &sig)
                    .map_err(|_| "Ed25519 verification failed".to_string())
            }
            Self::Rs256(vk) => {
                let sig = pkcs1v15::Signature::try_from(signature)
                    .map_err(|_| "Invalid RSA signature".to_string())?;
                vk.verify(message, &sig)
                    .map_err(|_| "RSA verification failed".to_string())
            }
        }
    }
}

fn map_descriptors(credentials: &[StoredCredential]) -> Vec<CredentialDescriptor> {
    credentials
        .iter()
        .map(|c| CredentialDescriptor {
            id: c.id.clone(),
            cred_type: "public-key",
            transports: c.transports.clone(),
        })
        .collect()
}

pub fn generate_registration_options<'a>(
    rp_id: &'a str,
    credentials: &[StoredCredential],
) -> RegistrationOptions<'a> {
    RegistrationOptions {
        challenge: random_b64url(32),
        rp: RpEntity {
            name: RP_NAME,
            id: rp_id,
        },
        user: UserEntity {
            id: URL_SAFE_NO_PAD.encode(USER_ID_BYTES),
            name: USER_NAME,
            display_name: USER_DISPLAY_NAME,
        },
        pub_key_cred_params: vec![
            PubKeyCredParam {
                alg: -8,
                cred_type: "public-key",
            },
            PubKeyCredParam {
                alg: -7,
                cred_type: "public-key",
            },
            PubKeyCredParam {
                alg: -257,
                cred_type: "public-key",
            },
        ],
        timeout: TIMEOUT_MS,
        attestation: "none",
        exclude_credentials: map_descriptors(credentials),
        authenticator_selection: AuthenticatorSelection {
            resident_key: "preferred",
            user_verification: "required",
            require_resident_key: false,
        },
    }
}

pub fn generate_authentication_options<'a>(
    rp_id: &'a str,
    credentials: &[StoredCredential],
    autofill: bool,
) -> AuthenticationOptions<'a> {
    AuthenticationOptions {
        challenge: random_b64url(32),
        rp_id,
        timeout: TIMEOUT_MS,
        user_verification: "required",
        allow_credentials: if autofill {
            None
        } else {
            Some(map_descriptors(credentials))
        },
    }
}

fn verify_client_data(
    raw_bytes: &[u8],
    expected_type: &str,
    expected_challenge: &str,
    expected_origin: &str,
) -> Result<(), String> {
    let client_data: ClientData =
        serde_json::from_slice(raw_bytes).map_err(|_| "Invalid clientDataJSON".to_string())?;
    if client_data.event_type != expected_type {
        return Err("Unexpected clientDataJSON type".to_string());
    }
    if client_data.challenge != expected_challenge {
        return Err("Challenge mismatch".to_string());
    }
    if client_data.origin != expected_origin {
        return Err("Origin mismatch".to_string());
    }
    if client_data.cross_origin == Some(true) {
        return Err("Cross-origin WebAuthn not allowed".to_string());
    }
    Ok(())
}

fn verify_rp_id_hash_and_flags(
    auth_data: &[u8],
    rp_id: &str,
    require_attested: bool,
) -> Result<(u8, u32), String> {
    if auth_data.len() < 37 {
        return Err("authenticatorData too short".to_string());
    }
    let expected_hash = Sha256::digest(rp_id.as_bytes());
    if !bool::from(auth_data[0..32].ct_eq(expected_hash.as_slice())) {
        return Err("rpIdHash mismatch".to_string());
    }
    let flags = auth_data[32];
    if (flags & FLAG_UP) == 0 {
        return Err("User presence flag missing".to_string());
    }
    if (flags & FLAG_UV) == 0 {
        return Err("User verification flag missing".to_string());
    }
    if (flags & FLAG_BS) != 0 && (flags & FLAG_BE) == 0 {
        return Err("Invalid backup state flags".to_string());
    }
    if require_attested && (flags & FLAG_AT) == 0 {
        return Err("Attested credential data flag missing".to_string());
    }
    let counter = u32::from_be_bytes([auth_data[33], auth_data[34], auth_data[35], auth_data[36]]);
    Ok((flags, counter))
}

fn cose_int(val: &Value) -> Option<i128> {
    match val {
        Value::Integer(n) => Some(i128::from(*n)),
        _ => None,
    }
}

fn cose_bytes(val: &Value) -> Option<&[u8]> {
    match val {
        Value::Bytes(b) => Some(b.as_slice()),
        _ => None,
    }
}

fn find_cose_field(entries: &[(Value, Value)], label: i128) -> Option<&Value> {
    entries
        .iter()
        .find(|(k, _)| cose_int(k) == Some(label))
        .map(|(_, v)| v)
}

pub fn parse_cose_public_key(cose_bytes_raw: &[u8]) -> Result<CosePublicKey, String> {
    let val: Value = ciborium::de::from_reader(Cursor::new(cose_bytes_raw))
        .map_err(|_| "Invalid COSE_Key CBOR".to_string())?;
    let Value::Map(entries) = val else {
        return Err("COSE_Key must be a CBOR map".to_string());
    };

    let kty = find_cose_field(&entries, 1)
        .and_then(cose_int)
        .ok_or_else(|| "Missing COSE kty".to_string())?;
    let alg = find_cose_field(&entries, 3)
        .and_then(cose_int)
        .ok_or_else(|| "Missing COSE alg".to_string())?;

    match (kty, alg) {
        // EC2 / ES256 (P-256)
        (2, -7) => {
            let crv = find_cose_field(&entries, -1)
                .and_then(cose_int)
                .ok_or_else(|| "Missing EC2 crv".to_string())?;
            if crv != 1 {
                return Err("Unsupported EC2 curve".to_string());
            }
            let x = find_cose_field(&entries, -2)
                .and_then(cose_bytes)
                .ok_or_else(|| "Missing EC2 x".to_string())?;
            let y = find_cose_field(&entries, -3)
                .and_then(cose_bytes)
                .ok_or_else(|| "Missing EC2 y".to_string())?;
            let x_arr: [u8; 32] = x
                .try_into()
                .map_err(|_| "Invalid P-256 coordinate length".to_string())?;
            let y_arr: [u8; 32] = y
                .try_into()
                .map_err(|_| "Invalid P-256 coordinate length".to_string())?;
            let point =
                p256::Sec1Point::from_affine_coordinates(&x_arr.into(), &y_arr.into(), false);
            let vk = p256::ecdsa::VerifyingKey::from_sec1_point(&point)
                .map_err(|_| "Invalid P-256 public key".to_string())?;
            Ok(CosePublicKey::Es256(vk))
        }
        // OKP / EdDSA (Ed25519)
        (1, -8) => {
            let crv = find_cose_field(&entries, -1)
                .and_then(cose_int)
                .ok_or_else(|| "Missing OKP crv".to_string())?;
            if crv != 6 {
                return Err("Unsupported OKP curve".to_string());
            }
            let x = find_cose_field(&entries, -2)
                .and_then(cose_bytes)
                .ok_or_else(|| "Missing OKP x".to_string())?;
            let x_arr: [u8; 32] = x
                .try_into()
                .map_err(|_| "Invalid Ed25519 public key length".to_string())?;
            let vk = ed25519_dalek::VerifyingKey::from_bytes(&x_arr)
                .map_err(|_| "Invalid Ed25519 public key".to_string())?;
            Ok(CosePublicKey::Ed25519(vk))
        }
        // RSA / RS256 (RSASSA-PKCS1-v1_5 + SHA-256)
        (3, -257) => {
            let n_bytes = find_cose_field(&entries, -1)
                .and_then(cose_bytes)
                .filter(|b| !b.is_empty())
                .ok_or_else(|| "Missing RSA modulus".to_string())?;
            let e_bytes = find_cose_field(&entries, -2)
                .and_then(cose_bytes)
                .filter(|b| !b.is_empty())
                .ok_or_else(|| "Missing RSA exponent".to_string())?;
            let n = BoxedUint::from_be_slice_vartime(n_bytes);
            let e = BoxedUint::from_be_slice_vartime(e_bytes);
            let pub_key =
                rsa::PublicKey::new(n, e).map_err(|_| "Invalid RSA public key".to_string())?;
            Ok(CosePublicKey::Rs256(Box::new(pkcs1v15::VerifyingKey::<
                Sha256,
            >::new(pub_key))))
        }
        _ => Err(format!("Unsupported COSE key type/alg: ({kty}, {alg})")),
    }
}

pub fn verify_registration(
    payload: &RegistrationResponsePayload,
    expected_challenge: &str,
    expected_origin: &str,
    expected_rp_id: &str,
) -> Result<StoredCredential, String> {
    if payload.cred_type != "public-key" || payload.id.is_empty() || payload.id != payload.raw_id {
        return Err("Invalid credential metadata".to_string());
    }

    let client_data_bytes = decode_b64url_lenient(&payload.response.client_data_json)?;
    verify_client_data(
        &client_data_bytes,
        "webauthn.create",
        expected_challenge,
        expected_origin,
    )?;

    let attestation_bytes = decode_b64url_lenient(&payload.response.attestation_object)?;
    let attestation: Value = ciborium::de::from_reader(Cursor::new(&attestation_bytes))
        .map_err(|_| "Invalid attestationObject CBOR".to_string())?;
    let Value::Map(att_map) = attestation else {
        return Err("attestationObject must be a CBOR map".to_string());
    };
    let auth_data = att_map
        .iter()
        .find_map(|(k, v)| match (k, v) {
            (Value::Text(key), Value::Bytes(bytes)) if key == "authData" => Some(bytes.as_slice()),
            _ => None,
        })
        .ok_or_else(|| "Missing authData in attestationObject".to_string())?;

    let (flags, counter) = verify_rp_id_hash_and_flags(auth_data, expected_rp_id, true)?;
    if auth_data.len() < 55 {
        return Err("Attested credential data truncated".to_string());
    }
    let cred_id_len = u16::from_be_bytes([auth_data[53], auth_data[54]]) as usize;
    if cred_id_len == 0 || cred_id_len > 1023 || 55 + cred_id_len >= auth_data.len() {
        return Err("Invalid credential ID length".to_string());
    }

    let cred_id_b64 = URL_SAFE_NO_PAD.encode(&auth_data[55..55 + cred_id_len]);
    if cred_id_b64 != payload.id {
        return Err("Credential ID mismatch".to_string());
    }

    let rest = &auth_data[55 + cred_id_len..];
    let mut cursor = Cursor::new(rest);
    let _first_cbor: Value = ciborium::de::from_reader(&mut cursor)
        .map_err(|_| "Invalid credentialPublicKey CBOR".to_string())?;
    let cose_len = cursor.position() as usize;
    if (flags & FLAG_ED) == 0 {
        if cose_len != rest.len() {
            return Err("Unexpected trailing bytes after credentialPublicKey".to_string());
        }
    } else {
        let _ext: Value = ciborium::de::from_reader(&mut cursor)
            .map_err(|_| "Invalid authenticator extensions CBOR".to_string())?;
        if cursor.position() as usize != rest.len() {
            return Err("Unexpected trailing bytes after extensions".to_string());
        }
    }

    let cose_key_bytes = &rest[..cose_len];
    let _ = parse_cose_public_key(cose_key_bytes)?;

    let transports = payload
        .response
        .transports
        .iter()
        .filter(|t| !t.is_empty() && t.len() <= 32)
        .cloned()
        .collect();

    Ok(StoredCredential {
        id: payload.id.clone(),
        public_key: URL_SAFE_NO_PAD.encode(cose_key_bytes),
        counter,
        transports,
    })
}

pub fn verify_authentication(
    payload: &AuthenticationResponsePayload,
    stored: &StoredCredential,
    expected_challenge: &str,
    expected_origin: &str,
    expected_rp_id: &str,
) -> Result<u32, String> {
    if payload.cred_type != "public-key" || payload.id != payload.raw_id || payload.id != stored.id
    {
        return Err("Credential ID mismatch".to_string());
    }

    let client_data_bytes = decode_b64url_lenient(&payload.response.client_data_json)?;
    verify_client_data(
        &client_data_bytes,
        "webauthn.get",
        expected_challenge,
        expected_origin,
    )?;

    let auth_data = decode_b64url_lenient(&payload.response.authenticator_data)?;
    let (_flags, new_counter) = verify_rp_id_hash_and_flags(&auth_data, expected_rp_id, false)?;

    // 同步通行密钥（iCloud / 1Password）counter 恒为 0；若启用非零计数器则要求严格递增。
    if (new_counter > 0 || stored.counter > 0) && new_counter <= stored.counter {
        return Err("Authenticator signCount did not increase".to_string());
    }

    let client_data_hash = Sha256::digest(&client_data_bytes);
    let mut signed_data = Vec::with_capacity(auth_data.len() + 32);
    signed_data.extend_from_slice(&auth_data);
    signed_data.extend_from_slice(client_data_hash.as_slice());

    let cose_key_bytes = decode_b64url_lenient(&stored.public_key)?;
    let public_key = parse_cose_public_key(&cose_key_bytes)?;
    let sig_bytes = decode_b64url_lenient(&payload.response.signature)?;
    public_key.verify(&signed_data, &sig_bytes)?;

    Ok(new_counter)
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::signature::Signer as _;
    use rsa::signature::SignatureEncoding;

    fn cbor_bytes(val: &Value) -> Vec<u8> {
        let mut buf = Vec::new();
        ciborium::ser::into_writer(val, &mut buf).unwrap();
        buf
    }

    fn build_attestation(rp_id: &str, cred_id: &[u8], cose_key: &[u8], counter: u32) -> String {
        let mut auth_data = Vec::new();
        auth_data.extend_from_slice(Sha256::digest(rp_id.as_bytes()).as_slice());
        auth_data.push(FLAG_UP | FLAG_UV | FLAG_AT | FLAG_BE | FLAG_BS);
        auth_data.extend_from_slice(&counter.to_be_bytes());
        auth_data.extend_from_slice(&[0u8; 16]); // aaguid
        auth_data.extend_from_slice(&(cred_id.len() as u16).to_be_bytes());
        auth_data.extend_from_slice(cred_id);
        auth_data.extend_from_slice(cose_key);

        let att = Value::Map(vec![
            (Value::Text("fmt".into()), Value::Text("none".into())),
            (Value::Text("attStmt".into()), Value::Map(vec![])),
            (Value::Text("authData".into()), Value::Bytes(auth_data)),
        ]);
        URL_SAFE_NO_PAD.encode(cbor_bytes(&att))
    }

    fn build_assertion_auth_data(rp_id: &str, counter: u32) -> Vec<u8> {
        let mut auth_data = Vec::new();
        auth_data.extend_from_slice(Sha256::digest(rp_id.as_bytes()).as_slice());
        auth_data.push(FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS);
        auth_data.extend_from_slice(&counter.to_be_bytes());
        auth_data
    }

    fn build_client_data(event_type: &str, challenge: &str, origin: &str) -> (Vec<u8>, String) {
        let raw = serde_json::json!({
            "type": event_type,
            "challenge": challenge,
            "origin": origin,
            "crossOrigin": false
        })
        .to_string()
        .into_bytes();
        let b64 = URL_SAFE_NO_PAD.encode(&raw);
        (raw, b64)
    }

    #[test]
    fn es256_registration_and_high_s_authentication() {
        let rp_id = "sub.example.com";
        let origin = "https://sub.example.com";
        let signing_key = p256::ecdsa::SigningKey::from_bytes((&[7u8; 32]).into()).unwrap();
        let point = signing_key.verifying_key().to_sec1_point(false);
        let cose_key = cbor_bytes(&Value::Map(vec![
            (Value::Integer(1.into()), Value::Integer(2.into())),
            (Value::Integer(3.into()), Value::Integer((-7).into())),
            (Value::Integer((-1).into()), Value::Integer(1.into())),
            (
                Value::Integer((-2).into()),
                Value::Bytes(point.x().unwrap().to_vec()),
            ),
            (
                Value::Integer((-3).into()),
                Value::Bytes(point.y().unwrap().to_vec()),
            ),
        ]));

        let cred_id = b"es256-credential-id";
        let cred_id_b64 = URL_SAFE_NO_PAD.encode(cred_id);
        let reg_challenge = "reg-challenge-1";
        let (_, reg_client_b64) = build_client_data("webauthn.create", reg_challenge, origin);
        let reg_payload = RegistrationResponsePayload {
            id: cred_id_b64.clone(),
            raw_id: cred_id_b64.clone(),
            cred_type: "public-key".into(),
            response: RegistrationInnerResponse {
                client_data_json: reg_client_b64,
                attestation_object: build_attestation(rp_id, cred_id, &cose_key, 1),
                transports: vec!["internal".into(), "hybrid".into()],
            },
        };
        let stored = verify_registration(&reg_payload, reg_challenge, origin, rp_id).unwrap();
        assert_eq!(stored.counter, 1);

        // 构造强制 high-S DER 签名，验证归一化逻辑能 100% 放行合法硬件认证器签名
        let auth_challenge = "auth-challenge-1";
        let (auth_client_raw, auth_client_b64) =
            build_client_data("webauthn.get", auth_challenge, origin);
        let auth_data = build_assertion_auth_data(rp_id, 2);
        let mut signed_data = auth_data.clone();
        signed_data.extend_from_slice(Sha256::digest(&auth_client_raw).as_slice());

        let raw_sig: p256::ecdsa::Signature = signing_key.sign(&signed_data);
        let high_sig = if raw_sig.normalize_s() != raw_sig {
            raw_sig
        } else {
            let (r, s) = raw_sig.split_scalars();
            p256::ecdsa::Signature::from_scalars(*r, -*s).unwrap()
        };
        assert_ne!(
            high_sig.normalize_s(),
            high_sig,
            "expected high-S signature"
        );

        let auth_payload = AuthenticationResponsePayload {
            id: cred_id_b64.clone(),
            raw_id: cred_id_b64,
            cred_type: "public-key".into(),
            response: AuthenticationInnerResponse {
                client_data_json: auth_client_b64,
                authenticator_data: URL_SAFE_NO_PAD.encode(&auth_data),
                signature: URL_SAFE_NO_PAD.encode(high_sig.to_der().as_bytes()),
            },
        };

        let next_counter =
            verify_authentication(&auth_payload, &stored, auth_challenge, origin, rp_id).unwrap();
        assert_eq!(next_counter, 2);

        // 计数器不递增时应被拒绝（防克隆）
        let mut updated = stored.clone();
        updated.counter = 2;
        assert!(
            verify_authentication(&auth_payload, &updated, auth_challenge, origin, rp_id).is_err()
        );

        // 错误 origin 应被拒绝
        assert!(verify_authentication(
            &auth_payload,
            &stored,
            auth_challenge,
            "https://evil.example",
            rp_id
        )
        .is_err());
    }

    #[test]
    fn ed25519_registration_and_zero_counter_sync_passkey() {
        let rp_id = "sub.example.com";
        let origin = "https://sub.example.com";
        let signing_key = ed25519_dalek::SigningKey::from_bytes(&[9u8; 32]);
        let cose_key = cbor_bytes(&Value::Map(vec![
            (Value::Integer(1.into()), Value::Integer(1.into())),
            (Value::Integer(3.into()), Value::Integer((-8).into())),
            (Value::Integer((-1).into()), Value::Integer(6.into())),
            (
                Value::Integer((-2).into()),
                Value::Bytes(signing_key.verifying_key().to_bytes().to_vec()),
            ),
        ]));

        let cred_id = b"ed25519-cred";
        let cred_id_b64 = URL_SAFE_NO_PAD.encode(cred_id);
        let (_, reg_client_b64) = build_client_data("webauthn.create", "c1", origin);
        let stored = verify_registration(
            &RegistrationResponsePayload {
                id: cred_id_b64.clone(),
                raw_id: cred_id_b64.clone(),
                cred_type: "public-key".into(),
                response: RegistrationInnerResponse {
                    client_data_json: reg_client_b64,
                    attestation_object: build_attestation(rp_id, cred_id, &cose_key, 0),
                    transports: vec![],
                },
            },
            "c1",
            origin,
            rp_id,
        )
        .unwrap();

        let (auth_client_raw, auth_client_b64) = build_client_data("webauthn.get", "c2", origin);
        let auth_data = build_assertion_auth_data(rp_id, 0);
        let mut signed_data = auth_data.clone();
        signed_data.extend_from_slice(Sha256::digest(&auth_client_raw).as_slice());
        let sig = signing_key.sign(&signed_data);

        let next_counter = verify_authentication(
            &AuthenticationResponsePayload {
                id: cred_id_b64.clone(),
                raw_id: cred_id_b64,
                cred_type: "public-key".into(),
                response: AuthenticationInnerResponse {
                    client_data_json: auth_client_b64,
                    authenticator_data: URL_SAFE_NO_PAD.encode(&auth_data),
                    signature: URL_SAFE_NO_PAD.encode(sig.to_bytes()),
                },
            },
            &stored,
            "c2",
            origin,
            rp_id,
        )
        .unwrap();
        assert_eq!(next_counter, 0);
    }

    #[test]
    fn rs256_registration_and_authentication() {
        use rsa::traits::PublicKeyParts;

        let rp_id = "sub.example.com";
        let origin = "https://sub.example.com";
        let priv_key = rsa::PrivateKey::new(&mut rand::rngs::SysRng, 2048).unwrap();
        let signing_key = pkcs1v15::SigningKey::<Sha256>::new(priv_key.clone());
        let cose_key = cbor_bytes(&Value::Map(vec![
            (Value::Integer(1.into()), Value::Integer(3.into())),
            (Value::Integer(3.into()), Value::Integer((-257).into())),
            (
                Value::Integer((-1).into()),
                Value::Bytes(priv_key.n_bytes().into_vec()),
            ),
            (
                Value::Integer((-2).into()),
                Value::Bytes(priv_key.e_bytes().into_vec()),
            ),
        ]));

        let cred_id = b"rs256-cred";
        let cred_id_b64 = URL_SAFE_NO_PAD.encode(cred_id);
        let (_, reg_client_b64) = build_client_data("webauthn.create", "rc1", origin);
        let stored = verify_registration(
            &RegistrationResponsePayload {
                id: cred_id_b64.clone(),
                raw_id: cred_id_b64.clone(),
                cred_type: "public-key".into(),
                response: RegistrationInnerResponse {
                    client_data_json: reg_client_b64,
                    attestation_object: build_attestation(rp_id, cred_id, &cose_key, 0),
                    transports: vec!["internal".into()],
                },
            },
            "rc1",
            origin,
            rp_id,
        )
        .unwrap();

        let (auth_client_raw, auth_client_b64) = build_client_data("webauthn.get", "rc2", origin);
        let auth_data = build_assertion_auth_data(rp_id, 1);
        let mut signed_data = auth_data.clone();
        signed_data.extend_from_slice(Sha256::digest(&auth_client_raw).as_slice());
        let sig = signing_key.sign(&signed_data);

        let next_counter = verify_authentication(
            &AuthenticationResponsePayload {
                id: cred_id_b64.clone(),
                raw_id: cred_id_b64,
                cred_type: "public-key".into(),
                response: AuthenticationInnerResponse {
                    client_data_json: auth_client_b64,
                    authenticator_data: URL_SAFE_NO_PAD.encode(&auth_data),
                    signature: URL_SAFE_NO_PAD.encode(sig.to_bytes()),
                },
            },
            &stored,
            "rc2",
            origin,
            rp_id,
        )
        .unwrap();
        assert_eq!(next_counter, 1);
    }
}
