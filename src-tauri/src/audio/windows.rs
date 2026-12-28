use super::{
    jitter::JitterBuffer,
    packet::{CHANNELS, FRAME_SAMPLES, SAMPLE_RATE},
};
use anyhow::{anyhow, Result};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::{self, JoinHandle},
    time::Duration,
};
use tokio::sync::mpsc;
use windows::Win32::{
    Media::Audio::{
        eConsole, eMultimedia, eRender, IAudioCaptureClient, IAudioClient, IAudioRenderClient,
        IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT,
        AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,
        AUDCLNT_STREAMFLAGS_LOOPBACK, AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
        DEVICE_STATE_ACTIVE, WAVEFORMATEX,
    },
    System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED},
};

const WAVE_FORMAT_PCM: u16 = 1;
const E_NOTFOUND_HRESULT: i32 = 0x80070490_u32 as i32;

unsafe fn resolve_render_device(enumerator: &IMMDeviceEnumerator, for_capture: bool) -> Result<IMMDevice> {
    if let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) {
        return Ok(dev);
    }
    if let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eRender, eConsole) {
        return Ok(dev);
    }
    if let Ok(collection) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) {
        if let Ok(count) = collection.GetCount() {
            if count > 0 {
                if let Ok(dev) = collection.Item(0) {
                    return Ok(dev);
                }
            }
        }
    }
    if for_capture {
        Err(anyhow!(
            "Windows 当前未检测到已启用的音频输出设备（系统喇叭无可用输出），WASAPI Loopback 无法采集声音。请在 Windows 声音设置中启用任一输出设备（如 Realtek Digital Output、显示器音频、耳机或虚拟声卡）后重试。"
        ))
    } else {
        Err(anyhow!(
            "Windows 当前未检测到已启用的音频输出设备，无法播放声音。请连接耳机/音箱或在 Windows 声音设置中启用音频输出设备。"
        ))
    }
}

fn format_wasapi_err(prefix: &str, e: windows::core::Error, for_capture: bool) -> anyhow::Error {
    if e.code().0 == E_NOTFOUND_HRESULT {
        if for_capture {
            anyhow!("Windows 当前未检测到已启用的音频输出设备，WASAPI Loopback 无法采集声音。请先在 Windows 声音设置中启用任一输出设备。")
        } else {
            anyhow!("Windows 当前未检测到已启用的音频输出设备，无法播放声音。")
        }
    } else {
        anyhow!("{prefix}：{e}")
    }
}

pub fn capture_supported() -> bool {
    true
}

pub fn playback_supported() -> bool {
    true
}

fn pcm_48k_stereo_format() -> WAVEFORMATEX {
    let block_align = CHANNELS * 2;
    WAVEFORMATEX {
        wFormatTag: WAVE_FORMAT_PCM,
        nChannels: CHANNELS,
        nSamplesPerSec: SAMPLE_RATE,
        nAvgBytesPerSec: SAMPLE_RATE * block_align as u32,
        nBlockAlign: block_align,
        wBitsPerSample: 16,
        cbSize: 0,
    }
}

struct ComGuard;
impl ComGuard {
    fn init() -> Result<Self> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(|e| anyhow!("COM 初始化失败：{e}"))?;
        }
        Ok(Self)
    }
}
impl Drop for ComGuard {
    fn drop(&mut self) {
        unsafe { CoUninitialize() };
    }
}

pub struct PlaybackHandle {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for PlaybackHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

pub fn start_playback(jitter: Arc<JitterBuffer>) -> Result<PlaybackHandle> {
    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = stop.clone();
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<()>>();
    let thread = thread::Builder::new()
        .name("ddc-wasapi-playback".into())
        .spawn(move || {
            let res = run_playback_loop(jitter, stop_flag, ready_tx);
            if let Err(e) = res {
                let _ = e;
            }
        })?;
    match ready_rx.recv_timeout(Duration::from_secs(3)) {
        Ok(Ok(())) => Ok(PlaybackHandle {
            stop,
            thread: Some(thread),
        }),
        Ok(Err(e)) => {
            stop.store(true, Ordering::Release);
            let _ = thread.join();
            Err(e)
        }
        Err(_) => {
            stop.store(true, Ordering::Release);
            let _ = thread.join();
            Err(anyhow!("初始化 Windows 音频播放超时"))
        }
    }
}

fn run_playback_loop(
    jitter: Arc<JitterBuffer>,
    stop: Arc<AtomicBool>,
    ready_tx: std::sync::mpsc::Sender<Result<()>>,
) -> Result<()> {
    let _com = match ComGuard::init() {
        Ok(c) => c,
        Err(e) => {
            let _ = ready_tx.send(Err(anyhow!("{e}")));
            return Err(e);
        }
    };
    let setup = unsafe {
        (|| -> Result<(IAudioClient, IAudioRenderClient, u32)> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| format_wasapi_err("无法初始化 Windows 音频枚举器", e, false))?;
            let device = resolve_render_device(&enumerator, false)?;
            let client: IAudioClient = device
                .Activate(CLSCTX_ALL, None)
                .map_err(|e| format_wasapi_err("无法激活 Windows 默认音频输出", e, false))?;
            let fmt = pcm_48k_stereo_format();
            let flags = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
            // 30 ms buffer duration (100-ns units).
            client
                .Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 300_000, 0, &fmt, None)
                .map_err(|e| format_wasapi_err("无法初始化 Windows 默认音频输出", e, false))?;
            let buffer_frames = client.GetBufferSize()?;
            let render: IAudioRenderClient = client.GetService()?;
            client.Start()?;
            Ok((client, render, buffer_frames))
        })()
    };
    let (client, render, buffer_frames) = match setup {
        Ok(v) => {
            let _ = ready_tx.send(Ok(()));
            v
        }
        Err(e) => {
            let msg = format!("{e:#}");
            let _ = ready_tx.send(Err(anyhow!("{msg}")));
            return Err(anyhow!("{msg}"));
        }
    };

    while !stop.load(Ordering::Acquire) {
        let padding = unsafe { client.GetCurrentPadding().unwrap_or(buffer_frames) };
        let avail = buffer_frames.saturating_sub(padding);
        if avail >= 240 {
            let to_write = avail.min(480);
            if let Ok(ptr) = unsafe { render.GetBuffer(to_write) } {
                let slice = unsafe {
                    std::slice::from_raw_parts_mut(
                        ptr as *mut i16,
                        to_write as usize * CHANNELS as usize,
                    )
                };
                jitter.pull(slice);
                let _ = unsafe { render.ReleaseBuffer(to_write, 0) };
            }
        }
        thread::sleep(Duration::from_millis(3));
    }
    let _ = unsafe { client.Stop() };
    Ok(())
}

pub struct CaptureHandle {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for CaptureHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

pub fn start_capture(tx: mpsc::Sender<Vec<i16>>) -> Result<CaptureHandle> {
    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = stop.clone();
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<()>>();
    let thread = thread::Builder::new()
        .name("ddc-wasapi-capture".into())
        .spawn(move || {
            let _ = run_capture_loop(tx, stop_flag, ready_tx);
        })?;
    match ready_rx.recv_timeout(Duration::from_secs(3)) {
        Ok(Ok(())) => Ok(CaptureHandle {
            stop,
            thread: Some(thread),
        }),
        Ok(Err(e)) => {
            stop.store(true, Ordering::Release);
            let _ = thread.join();
            Err(e)
        }
        Err(_) => {
            stop.store(true, Ordering::Release);
            let _ = thread.join();
            Err(anyhow!("初始化 Windows 系统音频采集超时"))
        }
    }
}

fn run_capture_loop(
    tx: mpsc::Sender<Vec<i16>>,
    stop: Arc<AtomicBool>,
    ready_tx: std::sync::mpsc::Sender<Result<()>>,
) -> Result<()> {
    let _com = match ComGuard::init() {
        Ok(c) => c,
        Err(e) => {
            let _ = ready_tx.send(Err(anyhow!("{e}")));
            return Err(e);
        }
    };
    let setup = unsafe {
        (|| -> Result<(IAudioClient, IAudioCaptureClient)> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| format_wasapi_err("无法初始化 Windows 音频枚举器", e, true))?;
            let device = resolve_render_device(&enumerator, true)?;
            let client: IAudioClient = device
                .Activate(CLSCTX_ALL, None)
                .map_err(|e| format_wasapi_err("无法激活 Windows WASAPI Loopback", e, true))?;
            let fmt = pcm_48k_stereo_format();
            let flags = AUDCLNT_STREAMFLAGS_LOOPBACK
                | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
            client
                .Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 200_000, 0, &fmt, None)
                .map_err(|e| format_wasapi_err("无法启动 Windows WASAPI Loopback 采集", e, true))?;
            let capture: IAudioCaptureClient = client.GetService()?;
            client.Start()?;
            Ok((client, capture))
        })()
    };
    let (client, capture) = match setup {
        Ok(v) => {
            let _ = ready_tx.send(Ok(()));
            v
        }
        Err(e) => {
            let msg = format!("{e:#}");
            let _ = ready_tx.send(Err(anyhow!("{msg}")));
            return Err(anyhow!("{msg}"));
        }
    };

    let mut pending: Vec<i16> = Vec::with_capacity(FRAME_SAMPLES * 4);
    while !stop.load(Ordering::Acquire) {
        let mut had_data = false;
        loop {
            let packet_frames = unsafe { capture.GetNextPacketSize().unwrap_or(0) };
            if packet_frames == 0 {
                break;
            }
            had_data = true;
            let mut data_ptr = std::ptr::null_mut();
            let mut num_frames = 0u32;
            let mut flags = 0u32;
            if unsafe {
                capture
                    .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                    .is_ok()
            } {
                let sample_count = num_frames as usize * CHANNELS as usize;
                if (flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 || data_ptr.is_null() {
                    pending.resize(pending.len() + sample_count, 0);
                } else {
                    let samples =
                        unsafe { std::slice::from_raw_parts(data_ptr as *const i16, sample_count) };
                    pending.extend_from_slice(samples);
                }
                let _ = unsafe { capture.ReleaseBuffer(num_frames) };
                while pending.len() >= FRAME_SAMPLES {
                    let frame: Vec<i16> = pending.drain(..FRAME_SAMPLES).collect();
                    let _ = tx.try_send(frame);
                }
            } else {
                break;
            }
        }
        if !had_data {
            thread::sleep(Duration::from_millis(3));
        }
    }
    let _ = unsafe { client.Stop() };
    Ok(())
}
