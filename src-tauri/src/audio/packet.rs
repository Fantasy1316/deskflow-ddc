use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use anyhow::{ensure, Result};
use hkdf::Hkdf;
use sha2::Sha256;

pub const PROTOCOL: u8 = 1;
pub const SAMPLE_RATE: u32 = 48_000;
pub const CHANNELS: u16 = 2;
/// 5 ms per packet at 48 kHz stereo = 240 stereo frames = 480 i16 samples = 960 PCM bytes.
pub const FRAME_STEREO_FRAMES: usize = 240;
pub const FRAME_SAMPLES: usize = FRAME_STEREO_FRAMES * CHANNELS as usize;
pub const FRAME_BYTES: usize = FRAME_SAMPLES * 2;
pub const HEADER_LEN: usize = 12;
pub const TAG_LEN: usize = 16;
pub const MAX_PACKET_LEN: usize = HEADER_LEN + FRAME_BYTES + TAG_LEN;

const MAGIC: [u8; 2] = *b"DA";
const VERSION: u8 = 1;
const CODEC_PCM16_48K_STEREO: u8 = 0;

pub struct AudioCipher {
    cipher: Aes256Gcm,
    nonce_prefix: [u8; 4],
}

impl AudioCipher {
    pub fn derive(pairing_key: &[u8; 32], salt_hex: &str) -> Result<Self> {
        let salt = hex::decode(salt_hex)?;
        ensure!(salt.len() == 32, "音频会话随机数无效");
        let hk = Hkdf::<Sha256>::new(Some(&salt), pairing_key);
        let mut material = [0u8; 36];
        hk.expand(b"deskflow-ddc-audio-v1", &mut material)
            .map_err(|_| anyhow::anyhow!("音频密钥派生失败"))?;
        let cipher = Aes256Gcm::new_from_slice(&material[..32])
            .map_err(|_| anyhow::anyhow!("音频加密器初始化失败"))?;
        let mut nonce_prefix = [0u8; 4];
        nonce_prefix.copy_from_slice(&material[32..36]);
        Ok(Self {
            cipher,
            nonce_prefix,
        })
    }

    fn nonce(&self, seq: u64) -> [u8; 12] {
        let mut iv = [0u8; 12];
        iv[..4].copy_from_slice(&self.nonce_prefix);
        iv[4..].copy_from_slice(&seq.to_be_bytes());
        iv
    }

    pub fn seal(&self, seq: u64, pcm: &[i16]) -> Result<Vec<u8>> {
        ensure!(
            !pcm.is_empty() && pcm.len() <= FRAME_SAMPLES,
            "音频帧长度超出限制"
        );
        let mut header = [0u8; HEADER_LEN];
        header[0..2].copy_from_slice(&MAGIC);
        header[2] = VERSION;
        header[3] = CODEC_PCM16_48K_STEREO;
        header[4..12].copy_from_slice(&seq.to_be_bytes());

        let mut plain = Vec::with_capacity(pcm.len() * 2);
        for &s in pcm {
            plain.extend_from_slice(&s.to_le_bytes());
        }
        let iv = self.nonce(seq);
        let ciphertext = self
            .cipher
            .encrypt(
                Nonce::from_slice(&iv),
                Payload {
                    msg: &plain,
                    aad: &header,
                },
            )
            .map_err(|_| anyhow::anyhow!("音频数据包加密失败"))?;

        let mut out = Vec::with_capacity(HEADER_LEN + ciphertext.len());
        out.extend_from_slice(&header);
        out.extend_from_slice(&ciphertext);
        Ok(out)
    }

    pub fn open(&self, packet: &[u8]) -> Result<(u64, Vec<i16>)> {
        ensure!(
            packet.len() > HEADER_LEN + TAG_LEN && packet.len() <= MAX_PACKET_LEN,
            "音频数据包长度无效"
        );
        let header = &packet[..HEADER_LEN];
        ensure!(
            header[0..2] == MAGIC
                && header[2] == VERSION
                && header[3] == CODEC_PCM16_48K_STEREO,
            "音频数据包头无效"
        );
        let seq = u64::from_be_bytes(header[4..12].try_into().unwrap());
        let iv = self.nonce(seq);
        let plain = self
            .cipher
            .decrypt(
                Nonce::from_slice(&iv),
                Payload {
                    msg: &packet[HEADER_LEN..],
                    aad: header,
                },
            )
            .map_err(|_| anyhow::anyhow!("音频数据包认证失败"))?;
        ensure!(plain.len() % 2 == 0, "音频采样对齐无效");
        let mut samples = Vec::with_capacity(plain.len() / 2);
        for chunk in plain.chunks_exact(2) {
            samples.push(i16::from_le_bytes([chunk[0], chunk[1]]));
        }
        Ok((seq, samples))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seal_and_open_roundtrip_and_tamper_rejection() {
        let key = [7u8; 32];
        let salt = hex::encode([3u8; 32]);
        let tx = AudioCipher::derive(&key, &salt).unwrap();
        let rx = AudioCipher::derive(&key, &salt).unwrap();

        let pcm: Vec<i16> = (0..FRAME_SAMPLES).map(|i| (i as i16).wrapping_mul(17)).collect();
        let mut pkt = tx.seal(42, &pcm).unwrap();
        assert_eq!(pkt.len(), MAX_PACKET_LEN);

        let (seq, decoded) = rx.open(&pkt).unwrap();
        assert_eq!(seq, 42);
        assert_eq!(decoded, pcm);

        // Tamper with header seq -> AAD verification fails.
        pkt[11] ^= 1;
        assert!(rx.open(&pkt).is_err());

        // Wrong key fails.
        let wrong = AudioCipher::derive(&[9u8; 32], &salt).unwrap();
        pkt[11] ^= 1;
        assert!(wrong.open(&pkt).is_err());
    }
}
