use super::jitter::JitterBuffer;
use anyhow::{bail, Result};
use std::sync::Arc;
use tokio::sync::mpsc;

pub fn capture_supported() -> bool {
    false
}

pub fn playback_supported() -> bool {
    false
}

pub struct PlaybackHandle;
pub struct CaptureHandle;

pub fn start_playback(_jitter: Arc<JitterBuffer>) -> Result<PlaybackHandle> {
    bail!("当前系统暂不支持跨设备音频播放")
}

pub fn start_capture(_tx: mpsc::Sender<Vec<i16>>) -> Result<CaptureHandle> {
    bail!("当前系统暂不支持系统音频采集")
}
