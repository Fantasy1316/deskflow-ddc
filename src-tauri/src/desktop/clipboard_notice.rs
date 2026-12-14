use super::*;
use crate::runtime::{ClipboardNotice, ClipboardNoticeKind};

pub(super) fn start(app: tauri::AppHandle, runtime: Arc<Runtime>) {
    let mut rx = runtime.clipboard.subscribe_notice();
    tauri::async_runtime::spawn(async move {
        let mut generation: u64 = 0;
        loop {
            tokio::select! {
                _ = runtime.shutdown.cancelled() => {
                    hide_platform(&app);
                    break;
                }
                changed = rx.changed() => {
                    if changed.is_err() {
                        hide_platform(&app);
                        break;
                    }
                }
            }
            generation = generation.wrapping_add(1);
            let notice = rx.borrow_and_update().clone();
            apply_notice(&app, notice.as_ref());
            sync_clipboard_cancel_item(
                &app,
                notice
                    .as_ref()
                    .is_some_and(|n| n.kind == ClipboardNoticeKind::Syncing),
            );
            sync_tray_tooltip(&app, &runtime.snapshot().await);

            if let Some(ref current) = notice {
                let clear_after = match current.kind {
                    ClipboardNoticeKind::Syncing => None,
                    ClipboardNoticeKind::Ready => Some(Duration::from_millis(2500)),
                    ClipboardNoticeKind::TooLarge => Some(Duration::from_millis(3500)),
                    ClipboardNoticeKind::Failed => Some(Duration::from_millis(3000)),
                };
                if let Some(delay) = clear_after {
                    let rt = runtime.clone();
                    let expected = current.clone();
                    let my_gen = generation;
                    let _ = my_gen;
                    tauri::async_runtime::spawn(async move {
                        tokio::select! {
                            _ = rt.shutdown.cancelled() => return,
                            _ = tokio::time::sleep(delay) => {}
                        }
                        if rt.clipboard.current_notice().as_ref() == Some(&expected) {
                            rt.clipboard.clear_notice();
                        }
                    });
                }
            }
        }
    });
}

fn shorten_label(label: &str, max_chars: usize) -> String {
    let chars: Vec<char> = label.chars().collect();
    if chars.len() <= max_chars || max_chars < 5 {
        return label.to_owned();
    }
    let tail = (max_chars / 3).clamp(4, 8);
    let head = max_chars.saturating_sub(tail + 1);
    let prefix: String = chars[..head].iter().collect();
    let suffix: String = chars[chars.len() - tail..].iter().collect();
    format!("{prefix}…{suffix}")
}

pub(super) fn refresh_locale(app: &tauri::AppHandle, runtime: &Runtime) {
    let notice = runtime.clipboard.current_notice();
    apply_notice(app, notice.as_ref());
}

#[cfg(any(windows, test))]
fn format_hud_text(notice: &ClipboardNotice) -> String {
    let short = shorten_label(&notice.label, 18);
    if crate::i18n::is_en() {
        return match notice.kind {
            ClipboardNoticeKind::Syncing => match notice.percent {
                Some(pct) if pct > 0 => format!("Syncing \"{short}\" {pct}%"),
                _ => format!("Syncing \"{short}\"…"),
            },
            ClipboardNoticeKind::Ready => format!("\"{short}\" ready to paste"),
            ClipboardNoticeKind::TooLarge => {
                format!("\"{short}\" exceeds 100 MB; use File Send")
            }
            ClipboardNoticeKind::Failed => format!("Failed to sync \"{short}\""),
        };
    }
    match notice.kind {
        ClipboardNoticeKind::Syncing => match notice.percent {
            Some(pct) if pct > 0 => format!("正在同步「{short}」{pct}%"),
            _ => format!("正在同步「{short}」…"),
        },
        ClipboardNoticeKind::Ready => format!("「{short}」已就绪，可粘贴"),
        ClipboardNoticeKind::TooLarge => format!("「{short}」超过 100 MB，请使用文件发送"),
        ClipboardNoticeKind::Failed => format!("「{short}」同步失败"),
    }
}

pub(super) fn tooltip_suffix(runtime: &Runtime) -> Option<String> {
    let notice = runtime.clipboard.current_notice()?;
    let short = shorten_label(&notice.label, 24);
    if crate::i18n::is_en() {
        return Some(match notice.kind {
            ClipboardNoticeKind::Syncing => format!("Syncing clipboard file \"{short}\""),
            ClipboardNoticeKind::Ready => "Clipboard file ready to paste".into(),
            ClipboardNoticeKind::TooLarge => "Clipboard file exceeds 100 MB; use File Send".into(),
            ClipboardNoticeKind::Failed => "Clipboard file sync failed".into(),
        });
    }
    Some(match notice.kind {
        ClipboardNoticeKind::Syncing => format!("正在同步剪贴板文件「{short}」"),
        ClipboardNoticeKind::Ready => "剪贴板文件已就绪，可粘贴".into(),
        ClipboardNoticeKind::TooLarge => "剪贴板文件超过 100 MB，请使用文件发送".into(),
        ClipboardNoticeKind::Failed => "剪贴板文件同步失败".into(),
    })
}

fn apply_notice(app: &tauri::AppHandle, notice: Option<&ClipboardNotice>) {
    #[cfg(target_os = "macos")]
    {
        if let Some(tray) = app.tray_by_id("main-tray") {
            let en = crate::i18n::is_en();
            let title = notice.map(|n| match n.kind {
                ClipboardNoticeKind::Syncing => match n.percent {
                    Some(pct) if pct > 0 => {
                        if en {
                            format!(" Syncing {pct}%")
                        } else {
                            format!(" 同步中 {pct}%")
                        }
                    }
                    _ => if en { " Syncing…" } else { " 同步中…" }.into(),
                },
                ClipboardNoticeKind::Ready => if en { " Ready" } else { " 可粘贴" }.into(),
                ClipboardNoticeKind::TooLarge => if en { " >100MB" } else { " 超过100MB" }.into(),
                ClipboardNoticeKind::Failed => if en { " Failed" } else { " 同步失败" }.into(),
            });
            let _ = tray.set_title(title.as_deref());
        }
    }
    #[cfg(windows)]
    {
        let _ = app;
        match notice {
            Some(n) => win_hud::show(&format_hud_text(n)),
            None => win_hud::hide(),
        }
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (app, notice);
    }
}

fn hide_platform(app: &tauri::AppHandle) {
    apply_notice(app, None);
}

#[cfg(windows)]
mod win_hud {
    use std::{
        ptr::{null, null_mut},
        sync::{Mutex, OnceLock},
    };
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, RECT, SIZE, WPARAM},
        Graphics::Gdi::{
            CreateFontW, CreateRoundRectRgn, CreateSolidBrush, GetDC, GetTextExtentPoint32W,
            InvalidateRect, ReleaseDC, SelectObject, SetBkMode, SetTextColor, SetWindowRgn,
            HBRUSH, HDC, TRANSPARENT,
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, MoveWindow,
            PostMessageW, RegisterClassW, SendMessageW, SetWindowPos, SetWindowTextW, ShowWindow,
            SystemParametersInfoW, TranslateMessage, CW_USEDEFAULT, HWND_TOPMOST, MSG,
            SPI_GETWORKAREA, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNOACTIVATE,
            WM_APP, WM_CTLCOLORSTATIC, WM_SETFONT, WNDCLASSW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TOPMOST, WS_POPUP,
        },
    };

    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: HWND,
            dw_attribute: u32,
            pv_attribute: *const std::ffi::c_void,
            cb_attribute: u32,
        ) -> i32;
    }

    const SS_CENTER: u32 = 0x0000_0001;
    const SS_NOPREFIX: u32 = 0x0000_0080;
    const SS_CENTERIMAGE: u32 = 0x0000_0200;
    const SS_ENDELLIPSIS: u32 = 0x0000_4000;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: u32 = 2;
    const HUD_BG_COLOR: u32 = 0x0026_2E28; // BGR for #282E26
    const HUD_TEXT_COLOR: u32 = 0x00F2_F6F2; // BGR for #F2F6F2

    const WM_UPDATE_TEXT: u32 = WM_APP + 101;
    const WM_HIDE_HUD: u32 = WM_APP + 102;
    const HUD_MIN_WIDTH: i32 = 240;
    const HUD_MAX_WIDTH: i32 = 520;
    const HUD_WIDTH: i32 = 368;
    const HUD_HEIGHT: i32 = 40;
    const HUD_PADDING_X: i32 = 16;
    const HUD_MARGIN: i32 = 16;

    static PENDING_TEXT: OnceLock<Mutex<String>> = OnceLock::new();
    static HUD_HWND: OnceLock<isize> = OnceLock::new();
    static HUD_BRUSH: OnceLock<isize> = OnceLock::new();

    fn bg_brush() -> HBRUSH {
        *HUD_BRUSH.get_or_init(|| unsafe { CreateSolidBrush(HUD_BG_COLOR) as isize }) as HBRUSH
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn pending_text() -> &'static Mutex<String> {
        PENDING_TEXT.get_or_init(|| Mutex::new(String::new()))
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_UPDATE_TEXT => {
                if let Ok(text) = pending_text().lock() {
                    let w = wide(&text);
                    SetWindowTextW(hwnd, w.as_ptr());
                }
                let mut area = RECT {
                    left: 0,
                    top: 0,
                    right: 1920,
                    bottom: 1080,
                };
                SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut area as *mut _ as *mut _, 0);
                let x = (area.right - HUD_WIDTH - HUD_MARGIN).max(area.left);
                let y = (area.bottom - HUD_HEIGHT - HUD_MARGIN).max(area.top);
                SetWindowPos(
                    hwnd,
                    HWND_TOPMOST,
                    x,
                    y,
                    HUD_WIDTH,
                    HUD_HEIGHT,
                    SWP_NOACTIVATE,
                );
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                0
            }
            WM_CTLCOLORSTATIC => {
                let hdc = wparam as HDC;
                SetTextColor(hdc, HUD_TEXT_COLOR);
                SetBkMode(hdc, TRANSPARENT as i32);
                bg_brush() as LRESULT
            }
            WM_HIDE_HUD => {
                ShowWindow(hwnd, SW_HIDE);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    fn ensure_hwnd() -> HWND {
        if let Some(&raw) = HUD_HWND.get() {
            return raw as HWND;
        }
        let (tx, rx) = std::sync::mpsc::sync_channel::<isize>(1);
        std::thread::spawn(move || unsafe {
            let hinst = GetModuleHandleW(null());
            let class_name = wide("DeskflowDDCClipboardHud");
            let wc = WNDCLASSW {
                style: 0,
                lpfnWndProc: Some(wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinst,
                hIcon: null_mut(),
                hCursor: null_mut(),
                hbrBackground: bg_brush(),
                lpszMenuName: null(),
                lpszClassName: class_name.as_ptr(),
            };
            RegisterClassW(&wc);
            let hwnd = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                class_name.as_ptr(),
                wide("").as_ptr(),
                WS_POPUP,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                HUD_WIDTH,
                HUD_HEIGHT,
                null_mut(),
                null_mut(),
                hinst,
                null(),
            );
            if !hwnd.is_null() {
                let pref = DWMWCP_ROUND;
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &pref as *const u32 as *const std::ffi::c_void,
                    std::mem::size_of::<u32>() as u32,
                );
            }
            let label = CreateWindowExW(
                0,
                wide("STATIC").as_ptr(),
                wide("").as_ptr(),
                windows_sys::Win32::UI::WindowsAndMessaging::WS_CHILD
                    | windows_sys::Win32::UI::WindowsAndMessaging::WS_VISIBLE
                    | SS_CENTER
                    | SS_CENTERIMAGE
                    | SS_NOPREFIX
                    | SS_ENDELLIPSIS,
                HUD_PADDING_X,
                0,
                HUD_WIDTH - HUD_PADDING_X * 2,
                HUD_HEIGHT,
                hwnd,
                null_mut(),
                hinst,
                null(),
            );
            let font_face = wide("Segoe UI");
            let font = CreateFontW(
                -14,
                0,
                0,
                0,
                500,
                0,
                0,
                0,
                1,
                0,
                0,
                5,
                0,
                font_face.as_ptr(),
            );
            if !label.is_null() && !font.is_null() {
                SendMessageW(label, WM_SETFONT, font as WPARAM, 1);
            }
            let target = if !label.is_null() { hwnd } else { hwnd };
            let _ = tx.send(target as isize);
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                if msg.message == WM_UPDATE_TEXT && !label.is_null() {
                    let mut text_width = HUD_WIDTH - HUD_PADDING_X * 2;
                    if let Ok(text) = pending_text().lock() {
                        let w = wide(&text);
                        SetWindowTextW(label, w.as_ptr());
                        let hdc = GetDC(label);
                        if !hdc.is_null() {
                            let prev_font = if !font.is_null() {
                                SelectObject(hdc, font as _)
                            } else {
                                null_mut()
                            };
                            let mut size = SIZE { cx: 0, cy: 0 };
                            let char_len = w.len().saturating_sub(1) as i32;
                            if char_len > 0
                                && GetTextExtentPoint32W(hdc, w.as_ptr(), char_len, &mut size) != 0
                                && size.cx > 0
                            {
                                text_width = size.cx;
                            }
                            if !prev_font.is_null() {
                                SelectObject(hdc, prev_font);
                            }
                            ReleaseDC(label, hdc);
                        }
                    }
                    let mut area = RECT {
                        left: 0,
                        top: 0,
                        right: 1920,
                        bottom: 1080,
                    };
                    SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut area as *mut _ as *mut _, 0);
                    let max_width = (area.right - area.left - HUD_MARGIN * 2)
                        .clamp(HUD_MIN_WIDTH, HUD_MAX_WIDTH);
                    let width = (text_width + HUD_PADDING_X * 2 + 8)
                        .clamp(HUD_MIN_WIDTH, max_width);
                    MoveWindow(
                        label,
                        HUD_PADDING_X,
                        0,
                        width - HUD_PADDING_X * 2,
                        HUD_HEIGHT,
                        1,
                    );
                    let x = (area.right - width - HUD_MARGIN).max(area.left);
                    let y = (area.bottom - HUD_HEIGHT - HUD_MARGIN).max(area.top);
                    SetWindowPos(
                        hwnd,
                        HWND_TOPMOST,
                        x,
                        y,
                        width,
                        HUD_HEIGHT,
                        SWP_NOACTIVATE,
                    );
                    // WS_POPUP without a DWM caption frame ignores Win11 corner
                    // preferences; apply an explicit rounded region on Win10/11.
                    let rgn = CreateRoundRectRgn(0, 0, width + 1, HUD_HEIGHT + 1, 16, 16);
                    if !rgn.is_null() {
                        SetWindowRgn(hwnd, rgn, 1);
                    }
                    ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    InvalidateRect(hwnd, null(), 1);
                    continue;
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
        let raw = rx.recv().unwrap_or(0);
        let _ = HUD_HWND.set(raw);
        raw as HWND
    }

    pub(super) fn show(text: &str) {
        if let Ok(mut guard) = pending_text().lock() {
            *guard = text.to_owned();
        }
        let hwnd = ensure_hwnd();
        if !hwnd.is_null() {
            unsafe {
                PostMessageW(hwnd, WM_UPDATE_TEXT, 0, 0);
                let _ = (SWP_NOMOVE, SWP_NOSIZE);
            }
        }
    }

    pub(super) fn hide() {
        if let Some(&raw) = HUD_HWND.get() {
            let hwnd = raw as HWND;
            if !hwnd.is_null() {
                unsafe {
                    PostMessageW(hwnd, WM_HIDE_HUD, 0, 0);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hud_text_middle_truncates_long_filenames_and_preserves_status() {
        let short = shorten_label("report.pdf", 18);
        assert_eq!(short, "report.pdf");

        let long = shorten_label("deskflow-ddc-win32-2026-12-09T02-39-41Z.json", 18);
        assert!(long.chars().count() <= 18);
        assert!(long.starts_with("deskflow-"));
        assert!(long.ends_with(".json"));
        assert!(long.contains('…'));

        let syncing = ClipboardNotice {
            kind: ClipboardNoticeKind::Syncing,
            label: "deskflow-ddc-win32-2026-12-09T02-39-41Z.json".into(),
            bytes: 10 * 1024 * 1024,
            percent: Some(65),
            message: String::new(),
        };
        let text = format_hud_text(&syncing);
        assert!(text.contains("正在同步「"));
        assert!(text.ends_with("65%"));
        assert!(text.contains(".json"));

        let ready = ClipboardNotice {
            kind: ClipboardNoticeKind::Ready,
            label: "这是一个非常非常长的中文文件夹名称测试.zip".into(),
            bytes: 1024,
            percent: None,
            message: String::new(),
        };
        let ready_text = format_hud_text(&ready);
        assert!(ready_text.contains('…'));
        assert!(ready_text.ends_with("已就绪，可粘贴"));
    }
}
