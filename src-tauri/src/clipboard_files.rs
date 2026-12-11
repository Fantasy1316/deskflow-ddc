//! Cross-platform file clipboard access (macOS NSPasteboard file URLs and
//! Windows CF_HDROP), keeping pure encoding and anti-loop helpers testable on
//! every build host.
#[cfg(windows)]
use anyhow::bail;
use anyhow::{ensure, Result};
use std::{
    path::{Path, PathBuf},
    sync::Arc,
};

pub const PROTOCOL: u8 = 1;
pub const MAX_CLIPBOARD_PATHS: usize = 1024;

pub trait ClipboardBackend: Send + Sync {
    fn supported(&self) -> bool;
    fn sequence(&self) -> Result<u64>;
    fn read_files(&self) -> Result<(u64, Vec<PathBuf>)>;
    fn write_files(&self, paths: &[PathBuf]) -> Result<u64>;
    /// Optional bounded plain-text read used only to detect Deskflow's
    /// filename-only clipboard echo (never logged or transmitted).
    fn read_text(&self) -> Result<Option<String>> {
        Ok(None)
    }
}

pub fn is_inside_dir(path: &Path, root: &Path) -> bool {
    if path.starts_with(root) {
        return true;
    }
    let normalized_path = normalize_path_str(&path.to_string_lossy());
    let normalized_root = normalize_path_str(&root.to_string_lossy());
    if normalized_root.is_empty() {
        return false;
    }
    let a = if cfg!(windows) {
        normalized_path.to_ascii_lowercase()
    } else {
        normalized_path
    };
    let b = if cfg!(windows) {
        normalized_root.to_ascii_lowercase()
    } else {
        normalized_root
    };
    a == b || a.starts_with(&format!("{b}/"))
}

fn normalize_path_str(raw: &str) -> String {
    let stripped = strip_windows_verbatim(raw);
    stripped.replace('\\', "/").trim_end_matches('/').to_owned()
}

pub fn strip_windows_verbatim(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_owned()
    } else {
        raw.to_owned()
    }
}

/// Build a Windows `DROPFILES` + UTF-16LE double-NUL-terminated payload.
pub fn encode_hdrop_payload(paths: &[String]) -> Result<Vec<u8>> {
    ensure!(
        !paths.is_empty() && paths.len() <= MAX_CLIPBOARD_PATHS,
        "剪贴板文件数量无效"
    );
    let mut wide: Vec<u16> = Vec::new();
    for path in paths {
        let clean = strip_windows_verbatim(path);
        ensure!(
            !clean.is_empty() && !clean.contains('\0'),
            "剪贴板文件路径无效"
        );
        wide.extend(clean.encode_utf16());
        wide.push(0);
    }
    wide.push(0);
    // DROPFILES header: pFiles (u32=20), pt.x (i32=0), pt.y (i32=0), fNC (i32=0), fWide (i32=1)
    let mut payload = Vec::with_capacity(20 + wide.len() * 2);
    payload.extend_from_slice(&20u32.to_le_bytes());
    payload.extend_from_slice(&0i32.to_le_bytes());
    payload.extend_from_slice(&0i32.to_le_bytes());
    payload.extend_from_slice(&0i32.to_le_bytes());
    payload.extend_from_slice(&1i32.to_le_bytes());
    for unit in wide {
        payload.extend_from_slice(&unit.to_le_bytes());
    }
    Ok(payload)
}

pub fn system_backend() -> Arc<dyn ClipboardBackend> {
    #[cfg(all(target_os = "macos", feature = "desktop"))]
    {
        Arc::new(mac::MacClipboard)
    }
    #[cfg(windows)]
    {
        Arc::new(win::WinClipboard)
    }
    #[cfg(not(any(windows, all(target_os = "macos", feature = "desktop"))))]
    {
        Arc::new(NoopClipboard)
    }
}

#[cfg(not(any(windows, all(target_os = "macos", feature = "desktop"))))]
struct NoopClipboard;

#[cfg(not(any(windows, all(target_os = "macos", feature = "desktop"))))]
impl ClipboardBackend for NoopClipboard {
    fn supported(&self) -> bool {
        false
    }
    fn sequence(&self) -> Result<u64> {
        Ok(0)
    }
    fn read_files(&self) -> Result<(u64, Vec<PathBuf>)> {
        Ok((0, vec![]))
    }
    fn write_files(&self, _paths: &[PathBuf]) -> Result<u64> {
        anyhow::bail!("当前平台暂不支持剪贴板文件同步")
    }
}

#[cfg(all(target_os = "macos", feature = "desktop"))]
mod mac {
    use super::*;
    use std::ffi::{c_char, CStr, CString};

    unsafe extern "C" {
        fn deskflow_ddc_clipboard_change_count() -> i64;
        fn deskflow_ddc_clipboard_read_files_json(out_change_count: *mut i64) -> *mut c_char;
        fn deskflow_ddc_clipboard_write_files_json(paths_json: *const c_char) -> i64;
        fn deskflow_ddc_clipboard_free_string(ptr: *mut c_char);
    }

    pub struct MacClipboard;

    impl ClipboardBackend for MacClipboard {
        fn supported(&self) -> bool {
            true
        }
        fn sequence(&self) -> Result<u64> {
            Ok(unsafe { deskflow_ddc_clipboard_change_count() } as u64)
        }
        fn read_files(&self) -> Result<(u64, Vec<PathBuf>)> {
            let mut count = 0i64;
            let raw = unsafe { deskflow_ddc_clipboard_read_files_json(&mut count) };
            ensure!(!raw.is_null(), "读取 macOS 剪贴板文件失败");
            let text = unsafe { CStr::from_ptr(raw) }.to_str().map(str::to_owned);
            unsafe { deskflow_ddc_clipboard_free_string(raw) };
            let paths: Vec<String> = serde_json::from_str(&text?)?;
            Ok((count as u64, paths.into_iter().map(PathBuf::from).collect()))
        }
        fn write_files(&self, paths: &[PathBuf]) -> Result<u64> {
            ensure!(
                !paths.is_empty() && paths.len() <= MAX_CLIPBOARD_PATHS,
                "剪贴板文件数量无效"
            );
            let strings: Vec<String> = paths
                .iter()
                .map(|p| {
                    ensure!(p.is_absolute(), "剪贴板路径必须为绝对路径");
                    Ok(p.to_string_lossy().into_owned())
                })
                .collect::<Result<_>>()?;
            let json = CString::new(serde_json::to_string(&strings)?)?;
            let count = unsafe { deskflow_ddc_clipboard_write_files_json(json.as_ptr()) };
            ensure!(count >= 0, "写入 macOS 剪贴板文件失败");
            Ok(count as u64)
        }
    }
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::{
        ffi::{c_void, OsString},
        os::windows::ffi::OsStringExt,
        ptr::null_mut,
        time::Duration,
    };

    const CF_UNICODETEXT: u32 = 13;
    const CF_HDROP: u32 = 15;
    const GMEM_MOVEABLE: u32 = 0x0002;
    const GMEM_ZEROINIT: u32 = 0x0040;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetClipboardSequenceNumber() -> u32;
        fn IsClipboardFormatAvailable(format: u32) -> i32;
        fn OpenClipboard(hwnd: *mut c_void) -> i32;
        fn CloseClipboard() -> i32;
        fn EmptyClipboard() -> i32;
        fn GetClipboardData(format: u32) -> *mut c_void;
        fn SetClipboardData(format: u32, mem: *mut c_void) -> *mut c_void;
    }

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn DragQueryFileW(hdrop: *mut c_void, file: u32, buf: *mut u16, cch: u32) -> u32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GlobalAlloc(flags: u32, bytes: usize) -> *mut c_void;
        fn GlobalLock(mem: *mut c_void) -> *mut c_void;
        fn GlobalUnlock(mem: *mut c_void) -> i32;
        fn GlobalFree(mem: *mut c_void) -> *mut c_void;
        fn GlobalSize(mem: *mut c_void) -> usize;
        fn GetLastError() -> u32;
    }

    struct ClipboardLock;
    impl ClipboardLock {
        fn acquire() -> Result<Self> {
            let mut last_err = 0u32;
            for attempt in 0..6 {
                if unsafe { OpenClipboard(null_mut()) } != 0 {
                    return Ok(Self);
                }
                last_err = unsafe { GetLastError() };
                if attempt < 5 {
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
            bail!("无法打开 Windows 剪贴板（可能正被其他程序占用，Win32 error={last_err}）")
        }
    }
    impl Drop for ClipboardLock {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }

    pub struct WinClipboard;

    impl ClipboardBackend for WinClipboard {
        fn supported(&self) -> bool {
            true
        }
        fn sequence(&self) -> Result<u64> {
            Ok(unsafe { GetClipboardSequenceNumber() } as u64)
        }
        fn read_files(&self) -> Result<(u64, Vec<PathBuf>)> {
            let seq = unsafe { GetClipboardSequenceNumber() } as u64;
            if unsafe { IsClipboardFormatAvailable(CF_HDROP) } == 0 {
                return Ok((seq, vec![]));
            }
            let _lock = ClipboardLock::acquire()?;
            let seq = unsafe { GetClipboardSequenceNumber() } as u64;
            let hdrop = unsafe { GetClipboardData(CF_HDROP) };
            if hdrop.is_null() {
                return Ok((seq, vec![]));
            }
            let count = unsafe { DragQueryFileW(hdrop, u32::MAX, null_mut(), 0) };
            if count == 0 || count as usize > MAX_CLIPBOARD_PATHS {
                return Ok((seq, vec![]));
            }
            let mut out = Vec::with_capacity(count as usize);
            for index in 0..count {
                let len = unsafe { DragQueryFileW(hdrop, index, null_mut(), 0) };
                if len == 0 || len > 32_768 {
                    continue;
                }
                let mut buf = vec![0u16; len as usize + 1];
                let copied = unsafe { DragQueryFileW(hdrop, index, buf.as_mut_ptr(), len + 1) };
                if copied == 0 {
                    continue;
                }
                let path = PathBuf::from(OsString::from_wide(&buf[..copied as usize]));
                if path.is_absolute() {
                    out.push(path);
                }
            }
            Ok((seq, out))
        }
        fn read_text(&self) -> Result<Option<String>> {
            if unsafe { IsClipboardFormatAvailable(CF_UNICODETEXT) } == 0 {
                return Ok(None);
            }
            let _lock = ClipboardLock::acquire()?;
            let handle = unsafe { GetClipboardData(CF_UNICODETEXT) };
            if handle.is_null() {
                return Ok(None);
            }
            let max_units = (unsafe { GlobalSize(handle) } / 2).min(4096);
            if max_units == 0 {
                return Ok(None);
            }
            let ptr = unsafe { GlobalLock(handle) } as *const u16;
            if ptr.is_null() {
                return Ok(None);
            }
            let slice = unsafe { std::slice::from_raw_parts(ptr, max_units) };
            let len = slice.iter().position(|&u| u == 0).unwrap_or(slice.len());
            let text = String::from_utf16_lossy(&slice[..len]);
            unsafe {
                GlobalUnlock(handle);
            }
            Ok(Some(text))
        }
        fn write_files(&self, paths: &[PathBuf]) -> Result<u64> {
            let strings: Vec<String> = paths
                .iter()
                .map(|p| {
                    ensure!(p.is_absolute(), "剪贴板路径必须为绝对路径");
                    Ok(p.to_string_lossy().into_owned())
                })
                .collect::<Result<_>>()?;
            let payload = encode_hdrop_payload(&strings)?;
            let hmem = unsafe { GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, payload.len()) };
            ensure!(!hmem.is_null(), "无法分配 Windows 剪贴板内存");
            let ptr = unsafe { GlobalLock(hmem) } as *mut u8;
            if ptr.is_null() {
                unsafe {
                    GlobalFree(hmem);
                }
                bail!("无法锁定 Windows 剪贴板内存");
            }
            unsafe {
                std::ptr::copy_nonoverlapping(payload.as_ptr(), ptr, payload.len());
                GlobalUnlock(hmem);
            }
            let lock = match ClipboardLock::acquire() {
                Ok(lock) => lock,
                Err(error) => {
                    unsafe {
                        GlobalFree(hmem);
                    }
                    return Err(error);
                }
            };
            if unsafe { EmptyClipboard() } == 0 {
                let err = unsafe { GetLastError() };
                drop(lock);
                unsafe {
                    GlobalFree(hmem);
                }
                bail!("清空 Windows 剪贴板失败（Win32 error={err}）");
            }
            if unsafe { SetClipboardData(CF_HDROP, hmem) }.is_null() {
                let err = unsafe { GetLastError() };
                drop(lock);
                unsafe {
                    GlobalFree(hmem);
                }
                bail!("写入 Windows 剪贴板文件失败（Win32 error={err}）");
            }
            // Ownership of `hmem` has transferred to Windows; do not free.
            drop(lock);
            Ok(unsafe { GetClipboardSequenceNumber() } as u64)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_windows_hdrop_payload_with_utf16_and_strips_verbatim_prefix() {
        let payload = encode_hdrop_payload(&[
            r"\\?\C:\Users\demo\文档.pdf".into(),
            r"\\?\UNC\server\share\a.txt".into(),
        ])
        .unwrap();
        assert_eq!(u32::from_le_bytes(payload[0..4].try_into().unwrap()), 20);
        assert_eq!(i32::from_le_bytes(payload[16..20].try_into().unwrap()), 1);
        let units: Vec<u16> = payload[20..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let mut expected: Vec<u16> = r"C:\Users\demo\文档.pdf".encode_utf16().collect();
        expected.push(0);
        expected.extend(r"\\server\share\a.txt".encode_utf16());
        expected.push(0);
        expected.push(0);
        assert_eq!(units, expected);
        assert!(encode_hdrop_payload(&[]).is_err());
    }

    #[test]
    fn detects_cached_paths_inside_clipboard_cache_root() {
        let root = Path::new("/tmp/app/clipboard-cache");
        assert!(is_inside_dir(
            Path::new("/tmp/app/clipboard-cache/abc/report.pdf"),
            root
        ));
        assert!(!is_inside_dir(
            Path::new("/tmp/app/clipboard-cache-other/report.pdf"),
            root
        ));
        assert!(is_inside_dir(
            Path::new(r"\\?\C:\Users\a\clipboard-cache\id\file.txt"),
            Path::new(r"C:\Users\a\clipboard-cache")
        ));
    }
}
