use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use anyhow::{bail, ensure, Context, Result};
use base64::{
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
    Engine,
};
use futures_util::{SinkExt, StreamExt};
use hkdf::Hkdf;
use rand::{Rng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::Duration;
use tokio::net::TcpStream;
use tokio_util::codec::{Framed, LinesCodec};

pub const MAX_FRAME: usize = 128 * 1024;
pub const SHORT_PIN_TTL: Duration = Duration::from_secs(180);
pub const SHORT_PIN_MAX_FAILURES: u8 = 5;
const PIN_KDF_ROUNDS: u32 = 10_000;

pub fn new_short_pin() -> String {
    let value: u32 = rand::thread_rng().gen_range(0..1_000_000);
    format!("{value:06}")
}

pub fn normalize_short_pin(input: &str) -> Option<String> {
    let digits: String = input
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '\u{00a0}' | '\t'))
        .collect();
    if digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_digit()) {
        Some(digits)
    } else {
        None
    }
}

fn derive_pin_key(pin: &str, client: &str, server: &str) -> [u8; 32] {
    let mut state: [u8; 32] = Sha256::new()
        .chain_update(b"deskflow-ddc-pin-v1:")
        .chain_update(pin.as_bytes())
        .chain_update(b":")
        .chain_update(client.as_bytes())
        .chain_update(b":")
        .chain_update(server.as_bytes())
        .finalize()
        .into();
    for round in 0..PIN_KDF_ROUNDS {
        state = Sha256::new()
            .chain_update(state)
            .chain_update(round.to_be_bytes())
            .finalize()
            .into();
    }
    state
}
pub fn pairing_key(code: &str) -> Result<[u8; 32]> {
    let compact = code.trim().strip_prefix("SB1-").unwrap_or(code.trim());
    let key = URL_SAFE_NO_PAD.decode(compact).context("配对码格式无效")?;
    ensure!(URL_SAFE_NO_PAD.encode(&key) == compact, "配对码格式无效");
    key.try_into()
        .map_err(|_| anyhow::anyhow!("配对码长度无效"))
}
pub fn new_pairing() -> String {
    let mut key = [0; 32];
    rand::thread_rng().fill_bytes(&mut key);
    format!("SB1-{}", URL_SAFE_NO_PAD.encode(key))
}
pub fn nonce() -> String {
    let mut bytes = [0; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Frame {
    seq: String,
    data: String,
    tag: String,
}
pub struct Codec {
    tx: [u8; 36],
    rx: [u8; 36],
    sent: u64,
    received: u64,
}
impl Codec {
    pub fn new(key: &[u8; 32], client: &str, server: &str, host: bool) -> Result<Self> {
        ensure!(client.len() == 64 && server.len() == 64, "握手随机数无效");
        let salt = hex::decode(format!("{client}{server}"))?;
        let hk = Hkdf::<Sha256>::new(Some(&salt), key);
        let mut s2c = [0; 36];
        let mut c2s = [0; 36];
        hk.expand(b"screenbridge-v1/server-to-client", &mut s2c)
            .map_err(|_| anyhow::anyhow!("密钥派生失败"))?;
        hk.expand(b"screenbridge-v1/client-to-server", &mut c2s)
            .map_err(|_| anyhow::anyhow!("密钥派生失败"))?;
        let (tx, rx) = if host { (s2c, c2s) } else { (c2s, s2c) };
        Ok(Self {
            tx,
            rx,
            sent: 0,
            received: 0,
        })
    }
    fn iv(material: &[u8; 36], seq: u64) -> [u8; 12] {
        let mut iv = [0; 12];
        iv[..4].copy_from_slice(&material[32..]);
        iv[4..].copy_from_slice(&seq.to_be_bytes());
        iv
    }
    pub fn seal(&mut self, value: &Value) -> Result<String> {
        let bytes = serde_json::to_vec(value)?;
        ensure!(bytes.len() <= MAX_FRAME / 2, "控制消息过大");
        let seq = self.sent;
        let iv = Self::iv(&self.tx, seq);
        let aad = format!("screenbridge-v1:{seq}");
        let cipher = Aes256Gcm::new_from_slice(&self.tx[..32]).unwrap();
        let data = cipher
            .encrypt(
                Nonce::from_slice(&iv),
                Payload {
                    msg: &bytes,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| anyhow::anyhow!("加密失败"))?;
        self.sent = self.sent.checked_add(1).context("消息序号耗尽")?;
        let (data, tag) = data.split_at(data.len() - 16);
        Ok(serde_json::to_string(&Frame {
            seq: seq.to_string(),
            data: STANDARD.encode(data),
            tag: STANDARD.encode(tag),
        })?)
    }
    pub fn open(&mut self, text: &str) -> Result<Value> {
        ensure!(text.len() <= MAX_FRAME, "控制消息过大");
        let f: Frame = serde_json::from_str(text)?;
        ensure!(f.seq == self.received.to_string(), "控制消息序号不匹配");
        let mut data = STANDARD.decode(f.data)?;
        let tag = STANDARD.decode(f.tag)?;
        ensure!(tag.len() == 16, "认证标记无效");
        data.extend(tag);
        let iv = Self::iv(&self.rx, self.received);
        let aad = format!("screenbridge-v1:{}", self.received);
        let cipher = Aes256Gcm::new_from_slice(&self.rx[..32]).unwrap();
        let bytes = cipher
            .decrypt(
                Nonce::from_slice(&iv),
                Payload {
                    msg: &data,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| anyhow::anyhow!("配对认证失败"))?;
        self.received = self.received.checked_add(1).context("消息序号耗尽")?;
        Ok(serde_json::from_slice(&bytes)?)
    }
}
pub struct Wire {
    pub socket: Framed<TcpStream, LinesCodec>,
    pub codec: Codec,
}
pub enum HostHandshakeResult {
    Connected { wire: Wire, used_pin: bool },
    PinMismatch,
    PinExpired,
}
impl Wire {
    pub async fn handshake(stream: TcpStream, key: [u8; 32], host: bool) -> Result<Self> {
        stream.set_nodelay(true)?;
        let mut socket = Framed::new(stream, LinesCodec::new_with_max_length(MAX_FRAME));
        let client;
        let server;
        if host {
            let hello: Value = serde_json::from_str(&socket.next().await.context("对端已断开")??)?;
            ensure!(
                hello["kind"] == "hello" && hello["version"] == 1,
                "控制协议不兼容"
            );
            client = hello["nonce"].as_str().context("缺少随机数")?.to_owned();
            server = nonce();
            socket
                .send(serde_json::json!({"kind":"challenge", "nonce":server}).to_string())
                .await?;
        } else {
            client = nonce();
            socket
                .send(serde_json::json!({"kind":"hello","version":1,"nonce":client}).to_string())
                .await?;
            let challenge: Value =
                serde_json::from_str(&socket.next().await.context("对端已断开")??)?;
            ensure!(challenge["kind"] == "challenge", "握手格式无效");
            server = challenge["nonce"]
                .as_str()
                .context("缺少随机数")?
                .to_owned();
        }
        let mut wire = Self {
            socket,
            codec: Codec::new(&key, &client, &server, host)?,
        };
        if !host {
            wire.send(&serde_json::json!({"kind":"auth"})).await?;
        }
        let auth = wire.receive().await?;
        ensure!(
            auth["kind"] == if host { "auth" } else { "accepted" },
            "配对认证失败"
        );
        if host {
            wire.send(&serde_json::json!({"kind":"accepted"})).await?;
        }
        Ok(wire)
    }

    pub async fn handshake_host_with_pin(
        stream: TcpStream,
        key: [u8; 32],
        pairing_code: &str,
        active_pin: Option<&str>,
    ) -> Result<HostHandshakeResult> {
        stream.set_nodelay(true)?;
        let mut socket = Framed::new(stream, LinesCodec::new_with_max_length(MAX_FRAME));
        let hello: Value = serde_json::from_str(&socket.next().await.context("对端已断开")??)?;
        ensure!(
            hello["kind"] == "hello" && hello["version"] == 1,
            "控制协议不兼容"
        );
        let client = hello["nonce"].as_str().context("缺少随机数")?.to_owned();
        let is_pin = hello["mode"].as_str() == Some("pin");
        if !is_pin {
            let server = nonce();
            socket
                .send(serde_json::json!({"kind":"challenge", "nonce":server}).to_string())
                .await?;
            let mut wire = Self {
                socket,
                codec: Codec::new(&key, &client, &server, true)?,
            };
            let auth = wire.receive().await?;
            ensure!(auth["kind"] == "auth", "配对认证失败");
            wire.send(&serde_json::json!({"kind":"accepted"})).await?;
            return Ok(HostHandshakeResult::Connected {
                wire,
                used_pin: false,
            });
        }
        let Some(pin) = active_pin else {
            let _ = socket
                .send(
                    serde_json::json!({
                        "kind": "error",
                        "message": "短配对码已过期，请在提供端刷新后重试"
                    })
                    .to_string(),
                )
                .await;
            return Ok(HostHandshakeResult::PinExpired);
        };
        let server = nonce();
        socket
            .send(serde_json::json!({"kind":"challenge", "nonce":server}).to_string())
            .await?;
        let pin_key = derive_pin_key(pin, &client, &server);
        let mut wire = Self {
            socket,
            codec: Codec::new(&pin_key, &client, &server, true)?,
        };
        let Some(raw_line) = wire.socket.next().await else {
            bail!("对端已断开");
        };
        let raw_line = raw_line.context("读取短配对码认证消息失败")?;
        match wire.codec.open(&raw_line) {
            Ok(auth) if auth["kind"] == "pin-auth" => {}
            _ => {
                let _ = wire
                    .socket
                    .send(
                        serde_json::json!({
                            "kind": "error",
                            "message": "短配对码错误，请核对提供端显示的 6 位数字"
                        })
                        .to_string(),
                    )
                    .await;
                return Ok(HostHandshakeResult::PinMismatch);
            }
        }
        wire.send(&serde_json::json!({
            "kind": "provision",
            "pairingCode": pairing_code
        }))
        .await?;
        wire.codec = Codec::new(&key, &client, &server, true)?;
        let confirm = wire.receive().await?;
        ensure!(confirm["kind"] == "accepted", "配对认证失败");
        Ok(HostHandshakeResult::Connected {
            wire,
            used_pin: true,
        })
    }

    pub async fn handshake_client_pin(stream: TcpStream, pin: &str) -> Result<(Self, String)> {
        stream.set_nodelay(true)?;
        let mut socket = Framed::new(stream, LinesCodec::new_with_max_length(MAX_FRAME));
        let client = nonce();
        socket
            .send(
                serde_json::json!({"kind":"hello","version":1,"mode":"pin","nonce":client})
                    .to_string(),
            )
            .await?;
        let response: Value =
            serde_json::from_str(&socket.next().await.context("对端已断开")??)?;
        if response["kind"] == "error" {
            bail!(
                "{}",
                response["message"]
                    .as_str()
                    .unwrap_or("短配对码验证失败，请刷新后重试")
            );
        }
        ensure!(response["kind"] == "challenge", "握手格式无效");
        let server = response["nonce"]
            .as_str()
            .context("缺少随机数")?
            .to_owned();
        let pin_key = derive_pin_key(pin, &client, &server);
        let mut wire = Self {
            socket,
            codec: Codec::new(&pin_key, &client, &server, false)?,
        };
        wire.send(&serde_json::json!({"kind":"pin-auth"})).await?;
        let raw_provision = wire.socket.next().await.context("对端已断开")??;
        if let Ok(value) = serde_json::from_str::<Value>(&raw_provision) {
            if value["kind"] == "error" {
                bail!(
                    "{}",
                    value["message"]
                        .as_str()
                        .unwrap_or("短配对码错误，请核对提供端显示的 6 位数字")
                );
            }
        }
        let provision = wire
            .codec
            .open(&raw_provision)
            .map_err(|_| anyhow::anyhow!("短配对码错误或已失效，请核对提供端显示的 6 位数字"))?;
        ensure!(provision["kind"] == "provision", "配对密钥下发格式无效");
        let code = provision["pairingCode"]
            .as_str()
            .context("未收到长期配对密钥")?
            .to_owned();
        let long_key = pairing_key(&code)?;
        wire.codec = Codec::new(&long_key, &client, &server, false)?;
        wire.send(&serde_json::json!({"kind":"accepted"})).await?;
        Ok((wire, code))
    }
    pub async fn send(&mut self, value: &Value) -> Result<()> {
        self.socket.send(self.codec.seal(value)?).await?;
        Ok(())
    }
    pub async fn receive(&mut self) -> Result<Value> {
        match self.socket.next().await {
            Some(line) => self.codec.open(&line?),
            None => bail!("对端已断开"),
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn typescript_interoperability_fixture() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/control-protocol.json"))
                .unwrap();
        let key: [u8; 32] = hex::decode(fixture["key"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        let c = fixture["clientNonce"].as_str().unwrap();
        let s = fixture["serverNonce"].as_str().unwrap();
        let mut sender = Codec::new(&key, c, s, true).unwrap();
        let mut receiver = Codec::new(&key, c, s, false).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&sender.seal(&fixture["payload"]).unwrap()).unwrap(),
            fixture["rustFrame"]
        );
        assert_eq!(
            receiver.open(&fixture["frame"].to_string()).unwrap(),
            fixture["payload"]
        );
    }
    #[test]
    fn detects_replay_and_wrong_key() {
        let c = "01".repeat(32);
        let s = "02".repeat(32);
        let mut a = Codec::new(&[7; 32], &c, &s, true).unwrap();
        let mut b = Codec::new(&[7; 32], &c, &s, false).unwrap();
        let frame = a.seal(&serde_json::json!({"kind":"ping"})).unwrap();
        assert_eq!(b.open(&frame).unwrap()["kind"], "ping");
        assert!(b.open(&frame).is_err());
        let mut wrong = Codec::new(&[8; 32], &c, &s, false).unwrap();
        assert!(wrong.open(&frame).is_err());
    }
    #[test]
    fn pairing_is_canonical() {
        let code = new_pairing();
        assert!(pairing_key(&code).is_ok());
        assert!(pairing_key("SB1-bad").is_err());
    }
    #[tokio::test]
    async fn actual_tcp_authentication_and_messages() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (s, _) = listener.accept().await.unwrap();
            let mut w = Wire::handshake(s, [3; 32], true).await.unwrap();
            let value = w.receive().await.unwrap();
            w.send(&value).await.unwrap();
        });
        let mut w = Wire::handshake(TcpStream::connect(addr).await.unwrap(), [3; 32], false)
            .await
            .unwrap();
        w.send(&serde_json::json!({"kind":"test"})).await.unwrap();
        assert_eq!(w.receive().await.unwrap()["kind"], "test");
        server.await.unwrap();
    }
    #[test]
    fn short_pin_normalization_and_generation() {
        let pin = new_short_pin();
        assert_eq!(pin.len(), 6);
        assert!(pin.bytes().all(|b| b.is_ascii_digit()));
        assert_eq!(normalize_short_pin("482 917").as_deref(), Some("482917"));
        assert_eq!(normalize_short_pin("482-917").as_deref(), Some("482917"));
        assert_eq!(normalize_short_pin("001234").as_deref(), Some("001234"));
        assert_eq!(normalize_short_pin("12345"), None);
        assert_eq!(normalize_short_pin("SB1-abc"), None);
    }
    #[tokio::test]
    async fn short_pin_handshake_provisions_long_term_key_and_upgrades_channel() {
        let long_code = new_pairing();
        let long_key = pairing_key(&long_code).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let host_code = long_code.clone();
        let server = tokio::spawn(async move {
            let (s, _) = listener.accept().await.unwrap();
            let HostHandshakeResult::Connected { mut wire, used_pin } =
                Wire::handshake_host_with_pin(s, long_key, &host_code, Some("482917"))
                    .await
                    .unwrap()
            else {
                panic!("expected connected");
            };
            assert!(used_pin);
            let value = wire.receive().await.unwrap();
            wire.send(&value).await.unwrap();
        });
        let (mut w, provisioned) =
            Wire::handshake_client_pin(TcpStream::connect(addr).await.unwrap(), "482917")
                .await
                .unwrap();
        assert_eq!(provisioned, long_code);
        w.send(&serde_json::json!({"kind":"upgraded"})).await.unwrap();
        assert_eq!(w.receive().await.unwrap()["kind"], "upgraded");
        server.await.unwrap();
    }
    #[tokio::test]
    async fn short_pin_handshake_detects_wrong_pin_and_expiry() {
        let long_code = new_pairing();
        let long_key = pairing_key(&long_code).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();

        let host_code = long_code.clone();
        let server = tokio::spawn(async move {
            let (s, _) = listener.accept().await.unwrap();
            let res = Wire::handshake_host_with_pin(s, long_key, &host_code, Some("482917"))
                .await
                .unwrap();
            assert!(matches!(res, HostHandshakeResult::PinMismatch));
        });
        let err = Wire::handshake_client_pin(TcpStream::connect(addr).await.unwrap(), "999999")
            .await
            .err()
            .unwrap();
        assert!(err.to_string().contains("短配对码错误"));
        server.await.unwrap();

        let listener2 = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr2 = listener2.local_addr().unwrap();
        let server2 = tokio::spawn(async move {
            let (s, _) = listener2.accept().await.unwrap();
            let res = Wire::handshake_host_with_pin(s, long_key, &long_code, None)
                .await
                .unwrap();
            assert!(matches!(res, HostHandshakeResult::PinExpired));
        });
        let err2 = Wire::handshake_client_pin(TcpStream::connect(addr2).await.unwrap(), "482917")
            .await
            .err()
            .unwrap();
        assert!(err2.to_string().contains("已过期"));
        server2.await.unwrap();
    }
    #[tokio::test]
    async fn host_with_pin_still_accepts_legacy_sb1_clients() {
        let long_code = new_pairing();
        let long_key = pairing_key(&long_code).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (s, _) = listener.accept().await.unwrap();
            let HostHandshakeResult::Connected { mut wire, used_pin } =
                Wire::handshake_host_with_pin(s, long_key, &long_code, Some("482917"))
                    .await
                    .unwrap()
            else {
                panic!("expected connected");
            };
            assert!(!used_pin);
            let value = wire.receive().await.unwrap();
            wire.send(&value).await.unwrap();
        });
        let mut w = Wire::handshake(TcpStream::connect(addr).await.unwrap(), long_key, false)
            .await
            .unwrap();
        w.send(&serde_json::json!({"kind":"legacy"})).await.unwrap();
        assert_eq!(w.receive().await.unwrap()["kind"], "legacy");
        server.await.unwrap();
    }
    #[tokio::test]
    async fn pin_disconnect_before_auth_is_not_classified_as_pin_mismatch() {
        let long_code = new_pairing();
        let long_key = pairing_key(&long_code).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let client = tokio::spawn(async move {
            let stream = TcpStream::connect(addr).await.unwrap();
            let mut socket = Framed::new(stream, LinesCodec::new_with_max_length(MAX_FRAME));
            socket
                .send(
                    serde_json::json!({"kind":"hello","version":1,"mode":"pin","nonce":nonce()})
                        .to_string(),
                )
                .await
                .unwrap();
            let _ = socket.next().await;
            // Drop socket without sending pin-auth (simulates network timeout/disconnect).
        });
        let (s, _) = listener.accept().await.unwrap();
        let err = Wire::handshake_host_with_pin(s, long_key, &long_code, Some("482917"))
            .await
            .err()
            .expect("disconnect should return Err instead of PinMismatch");
        assert!(err.to_string().contains("对端已断开"), "{err:#}");
        client.await.unwrap();
    }
}
