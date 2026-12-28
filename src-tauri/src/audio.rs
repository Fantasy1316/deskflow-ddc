pub mod jitter;
pub mod packet;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
use macos as backend;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
use windows as backend;

#[cfg(not(any(target_os = "macos", windows)))]
mod stub;
#[cfg(not(any(target_os = "macos", windows)))]
use stub as backend;

pub use packet::PROTOCOL;

use anyhow::Result;
use jitter::JitterBuffer;
use packet::{AudioCipher, MAX_PACKET_LEN};
use serde::Serialize;
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    sync::{
        atomic::{AtomicBool, AtomicU8, Ordering},
        Arc, Mutex,
    },
};
use tokio::{net::UdpSocket, sync::mpsc};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Copy, Debug, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AudioMode {
    #[default]
    Off,
    Sending,
    Receiving,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStatus {
    pub mode: AudioMode,
    pub muted: bool,
    pub volume: u8,
    pub capture_supported: bool,
    pub playback_supported: bool,
    pub peer_supported: bool,
    pub peer_capture_supported: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl Default for AudioStatus {
    fn default() -> Self {
        Self {
            mode: AudioMode::Off,
            muted: false,
            volume: 100,
            capture_supported: backend::capture_supported(),
            playback_supported: backend::playback_supported(),
            peer_supported: false,
            peer_capture_supported: false,
            error: None,
        }
    }
}

pub fn capture_supported() -> bool {
    backend::capture_supported()
}

pub fn playback_supported() -> bool {
    backend::playback_supported()
}

enum ActiveStream {
    Sending {
        cancel: CancellationToken,
        _capture: backend::CaptureHandle,
    },
    Receiving {
        cancel: CancellationToken,
        jitter: Arc<JitterBuffer>,
        _playback: backend::PlaybackHandle,
    },
}

pub struct AudioEngine {
    active: Mutex<Option<ActiveStream>>,
    volume: AtomicU8,
    muted: AtomicBool,
    peer_supported: AtomicBool,
    peer_capture_supported: AtomicBool,
    error: Mutex<Option<String>>,
}

impl AudioEngine {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
            volume: AtomicU8::new(100),
            muted: AtomicBool::new(false),
            peer_supported: AtomicBool::new(false),
            peer_capture_supported: AtomicBool::new(false),
            error: Mutex::new(None),
        }
    }

    pub fn set_peer_capabilities(&self, supported: bool, capture_supported: bool) {
        self.peer_supported.store(supported, Ordering::Relaxed);
        self.peer_capture_supported
            .store(capture_supported, Ordering::Relaxed);
    }

    pub fn status(&self) -> AudioStatus {
        let mode = match self.active.lock().unwrap().as_ref() {
            Some(ActiveStream::Sending { .. }) => AudioMode::Sending,
            Some(ActiveStream::Receiving { .. }) => AudioMode::Receiving,
            None => AudioMode::Off,
        };
        AudioStatus {
            mode,
            muted: self.muted.load(Ordering::Relaxed),
            volume: self.volume.load(Ordering::Relaxed),
            capture_supported: capture_supported(),
            playback_supported: playback_supported(),
            peer_supported: self.peer_supported.load(Ordering::Relaxed),
            peer_capture_supported: self.peer_capture_supported.load(Ordering::Relaxed),
            error: self.error.lock().unwrap().clone(),
        }
    }

    pub fn set_volume(&self, volume: u8) {
        let v = volume.min(100);
        self.volume.store(v, Ordering::Relaxed);
        if let Some(ActiveStream::Receiving { jitter, .. }) = self.active.lock().unwrap().as_ref() {
            jitter.set_volume(v);
        }
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
        if let Some(ActiveStream::Receiving { jitter, .. }) = self.active.lock().unwrap().as_ref() {
            jitter.set_muted(muted);
        }
    }

    pub fn set_error(&self, msg: Option<String>) {
        *self.error.lock().unwrap() = msg;
    }

    pub fn stop(&self) {
        if let Some(stream) = self.active.lock().unwrap().take() {
            match stream {
                ActiveStream::Sending { cancel, .. } | ActiveStream::Receiving { cancel, .. } => {
                    cancel.cancel();
                }
            }
        }
    }

    /// Starts UDP receiver + native audio playback; returns `(local_udp_port, salt_hex)`.
    pub async fn start_receiving(
        &self,
        pairing_key: [u8; 32],
        peer_ip: IpAddr,
    ) -> Result<(u16, String)> {
        self.stop();
        self.set_error(None);

        let bind_addr = match peer_ip {
            IpAddr::V4(_) => SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 0),
            IpAddr::V6(_) => SocketAddr::new(IpAddr::V6(Ipv6Addr::UNSPECIFIED), 0),
        };
        let socket = UdpSocket::bind(bind_addr).await?;
        let local_port = socket.local_addr()?.port();
        let salt = crate::protocol::nonce();
        let cipher = AudioCipher::derive(&pairing_key, &salt)?;

        let jitter = Arc::new(JitterBuffer::new(
            self.volume.load(Ordering::Relaxed),
            self.muted.load(Ordering::Relaxed),
        ));
        let playback = backend::start_playback(jitter.clone())?;
        let cancel = CancellationToken::new();
        let rx_cancel = cancel.clone();
        let rx_jitter = jitter.clone();

        tokio::spawn(async move {
            let mut buf = [0u8; MAX_PACKET_LEN + 64];
            loop {
                tokio::select! {
                    _ = rx_cancel.cancelled() => break,
                    res = socket.recv_from(&mut buf) => {
                        let Ok((len, from)) = res else { break };
                        if from.ip() != peer_ip {
                            continue;
                        }
                        if let Ok((seq, samples)) = cipher.open(&buf[..len]) {
                            rx_jitter.push(seq, &samples);
                        }
                    }
                }
            }
        });

        *self.active.lock().unwrap() = Some(ActiveStream::Receiving {
            cancel,
            jitter,
            _playback: playback,
        });
        Ok((local_port, salt))
    }

    /// Starts native system audio capture + encrypted UDP streaming to `target`.
    pub async fn start_sending(
        &self,
        pairing_key: [u8; 32],
        target: SocketAddr,
        salt_hex: &str,
    ) -> Result<()> {
        self.stop();
        self.set_error(None);

        let bind_addr = match target.ip() {
            IpAddr::V4(_) => SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 0),
            IpAddr::V6(_) => SocketAddr::new(IpAddr::V6(Ipv6Addr::UNSPECIFIED), 0),
        };
        let socket = UdpSocket::bind(bind_addr).await?;
        socket.connect(target).await?;
        let cipher = AudioCipher::derive(&pairing_key, salt_hex)?;

        let (tx, mut rx) = mpsc::channel::<Vec<i16>>(64);
        let capture = backend::start_capture(tx)?;
        let cancel = CancellationToken::new();
        let tx_cancel = cancel.clone();

        tokio::spawn(async move {
            let mut seq: u64 = 1;
            loop {
                tokio::select! {
                    _ = tx_cancel.cancelled() => break,
                    maybe_frame = rx.recv() => {
                        let Some(frame) = maybe_frame else { break };
                        if let Ok(pkt) = cipher.seal(seq, &frame) {
                            let _ = socket.send(&pkt).await;
                            seq = seq.wrapping_add(1);
                        }
                    }
                }
            }
        });

        *self.active.lock().unwrap() = Some(ActiveStream::Sending {
            cancel,
            _capture: capture,
        });
        Ok(())
    }
}
