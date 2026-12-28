use super::{jitter::JitterBuffer, packet::FRAME_SAMPLES};
use anyhow::{bail, Result};
use std::{
    ffi::{c_char, c_void, CStr},
    sync::Arc,
};
use tokio::sync::mpsc;

type PullCallback = extern "C" fn(ctx: *mut c_void, buf: *mut i16, sample_count: u32);
type PushCallback = extern "C" fn(ctx: *mut c_void, samples: *const i16, sample_count: u32);

extern "C" {
    fn ddc_audio_capture_supported() -> bool;
    fn ddc_audio_playback_start(cb: PullCallback, ctx: *mut c_void) -> *mut c_void;
    fn ddc_audio_playback_stop(handle: *mut c_void);
    fn ddc_audio_capture_start(
        cb: PushCallback,
        ctx: *mut c_void,
        err_buf: *mut c_char,
        err_cap: usize,
    ) -> *mut c_void;
    fn ddc_audio_capture_stop(handle: *mut c_void);
}

pub fn capture_supported() -> bool {
    unsafe { ddc_audio_capture_supported() }
}

pub fn playback_supported() -> bool {
    true
}

struct PlaybackCtx {
    jitter: Arc<JitterBuffer>,
}

extern "C" fn on_pull(ctx: *mut c_void, buf: *mut i16, sample_count: u32) {
    if ctx.is_null() || buf.is_null() || sample_count == 0 {
        return;
    }
    let state = unsafe { &*(ctx as *const PlaybackCtx) };
    let slice = unsafe { std::slice::from_raw_parts_mut(buf, sample_count as usize) };
    state.jitter.pull(slice);
}

pub struct PlaybackHandle {
    raw: *mut c_void,
    ctx: *mut PlaybackCtx,
}

unsafe impl Send for PlaybackHandle {}
unsafe impl Sync for PlaybackHandle {}

impl Drop for PlaybackHandle {
    fn drop(&mut self) {
        if !self.raw.is_null() {
            unsafe { ddc_audio_playback_stop(self.raw) };
            self.raw = std::ptr::null_mut();
        }
        if !self.ctx.is_null() {
            unsafe { drop(Box::from_raw(self.ctx)) };
            self.ctx = std::ptr::null_mut();
        }
    }
}

pub fn start_playback(jitter: Arc<JitterBuffer>) -> Result<PlaybackHandle> {
    let ctx = Box::into_raw(Box::new(PlaybackCtx { jitter }));
    let raw = unsafe { ddc_audio_playback_start(on_pull, ctx as *mut c_void) };
    if raw.is_null() {
        unsafe { drop(Box::from_raw(ctx)) };
        bail!("无法打开 macOS 默认音频输出设备");
    }
    Ok(PlaybackHandle { raw, ctx })
}

struct CaptureCtx {
    tx: mpsc::Sender<Vec<i16>>,
    pending: Vec<i16>,
}

extern "C" fn on_push(ctx: *mut c_void, samples: *const i16, sample_count: u32) {
    if ctx.is_null() || samples.is_null() || sample_count == 0 {
        return;
    }
    let state = unsafe { &mut *(ctx as *mut CaptureCtx) };
    let slice = unsafe { std::slice::from_raw_parts(samples, sample_count as usize) };
    state.pending.extend_from_slice(slice);
    while state.pending.len() >= FRAME_SAMPLES {
        let frame: Vec<i16> = state.pending.drain(..FRAME_SAMPLES).collect();
        let _ = state.tx.try_send(frame);
    }
}

pub struct CaptureHandle {
    raw: *mut c_void,
    ctx: *mut CaptureCtx,
}

unsafe impl Send for CaptureHandle {}
unsafe impl Sync for CaptureHandle {}

impl Drop for CaptureHandle {
    fn drop(&mut self) {
        if !self.raw.is_null() {
            unsafe { ddc_audio_capture_stop(self.raw) };
            self.raw = std::ptr::null_mut();
        }
        if !self.ctx.is_null() {
            unsafe { drop(Box::from_raw(self.ctx)) };
            self.ctx = std::ptr::null_mut();
        }
    }
}

pub fn start_capture(tx: mpsc::Sender<Vec<i16>>) -> Result<CaptureHandle> {
    if !capture_supported() {
        bail!("macOS 系统音频采集需要 macOS 14.2 或更高版本");
    }
    let ctx = Box::into_raw(Box::new(CaptureCtx {
        tx,
        pending: Vec::with_capacity(FRAME_SAMPLES * 4),
    }));
    let mut err_buf = [0 as c_char; 256];
    let raw = unsafe {
        ddc_audio_capture_start(on_push, ctx as *mut c_void, err_buf.as_mut_ptr(), err_buf.len())
    };
    if raw.is_null() {
        unsafe { drop(Box::from_raw(ctx)) };
        let detail = unsafe { CStr::from_ptr(err_buf.as_ptr()) }
            .to_string_lossy()
            .trim()
            .to_string();
        if detail.is_empty() {
            bail!("无法启动 macOS 系统音频采集，请检查系统音频录制权限");
        }
        bail!("无法启动 macOS 系统音频采集：{detail}");
    }
    Ok(CaptureHandle { raw, ctx })
}
