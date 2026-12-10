use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
pub(crate) mod mac;
pub(crate) mod retained;
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
#[derive(Clone, Serialize, Deserialize, PartialEq)]
pub struct Panel {
    pub id: String,
    pub name: String,
    pub internal: bool,
    pub bounds: Bounds,
}
impl Bounds {
    pub fn contains(&self, p: Point) -> bool {
        p.x >= self.x && p.x < self.x + self.width && p.y >= self.y && p.y < self.y + self.height
    }
}
pub fn selected<'a>(panels: &'a [Panel], id: &str) -> Option<&'a Panel> {
    panels.iter().find(|p| {
        if id == "internal" {
            p.internal
        } else {
            p.id == id
        }
    })
}
pub fn seam(previous: Point, current: Point, b: &Bounds, side: &str) -> Option<f64> {
    if !b.contains(previous) {
        return None;
    }
    let horizontal = side == "left" || side == "right";
    let forward = side == "left" || side == "top";
    let (start, end, origin, size, cross_start, cross_end, cross_origin, cross_size) = if horizontal
    {
        (
            previous.x, current.x, b.x, b.width, previous.y, current.y, b.y, b.height,
        )
    } else {
        (
            previous.y, current.y, b.y, b.height, previous.x, current.x, b.x, b.width,
        )
    };
    let boundary = if forward {
        origin + size - 2.0
    } else {
        origin + 1.0
    };
    if if forward {
        end <= start || end < boundary
    } else {
        end >= start || end > boundary
    } {
        return None;
    }
    let t = ((boundary - start) / (end - start)).clamp(0.0, 1.0);
    let cross = cross_start + t * (cross_end - cross_start);
    if cross < cross_origin || cross >= cross_origin + cross_size {
        return None;
    }
    Some(((cross - cross_origin) / (cross_size - 1.0).max(1.0)).clamp(0.0, 1.0))
}
pub fn exit(panels: &[Panel], side: &str, position: f64) -> Result<Point> {
    ensure!(
        !panels.is_empty() && position.is_finite() && (0.0..=1.0).contains(&position),
        "跨屏位置无效"
    );
    let horizontal = side == "left" || side == "right";
    let forward = side == "left" || side == "top";
    let start = panels
        .iter()
        .map(|p| if horizontal { p.bounds.x } else { p.bounds.y })
        .fold(f64::INFINITY, f64::min);
    let end = panels
        .iter()
        .map(|p| {
            if horizontal {
                p.bounds.x + p.bounds.width
            } else {
                p.bounds.y + p.bounds.height
            }
        })
        .fold(f64::NEG_INFINITY, f64::max);
    let lo = panels
        .iter()
        .map(|p| if horizontal { p.bounds.y } else { p.bounds.x })
        .fold(f64::INFINITY, f64::min);
    let hi = panels
        .iter()
        .map(|p| {
            if horizontal {
                p.bounds.y + p.bounds.height
            } else {
                p.bounds.x + p.bounds.width
            }
        })
        .fold(f64::NEG_INFINITY, f64::max);
    let edge = if forward { end - 1.0 } else { start };
    let desired = lo + position * (hi - lo - 1.0).max(0.0);
    let cross = panels
        .iter()
        .filter_map(|p| {
            let b = &p.bounds;
            let (origin, size, cross, size_cross) = if horizontal {
                (b.x, b.width, b.y, b.height)
            } else {
                (b.y, b.height, b.x, b.width)
            };
            if edge < origin || edge >= origin + size {
                None
            } else {
                Some(desired.clamp(cross, cross + size_cross - 1.0))
            }
        })
        .min_by(|a, b| (a - desired).abs().total_cmp(&(b - desired).abs()))
        .ok_or_else(|| anyhow::anyhow!("找不到跨屏边缘"))?;
    Ok(if horizontal {
        Point { x: edge, y: cross }
    } else {
        Point { x: cross, y: edge }
    })
}
pub fn landing(b: &Bounds, current: Point, side: &str) -> Point {
    let margin = 24.0_f64.min(b.width / 4.0).min(b.height / 4.0);
    let mut p = Point {
        x: current.x.clamp(b.x + margin, b.x + b.width - margin),
        y: current.y.clamp(b.y + margin, b.y + b.height - margin),
    };
    match side {
        "left" => p.x = b.x + b.width - margin,
        "right" => p.x = b.x + margin,
        "top" => p.y = b.y + b.height - margin,
        "bottom" => p.y = b.y + margin,
        _ => {}
    }
    p
}
/// Two distinct provider positions force a real outward motion even when the
/// pointer was already parked on the border before its edge opened.
pub fn edge_approach(panels: &[Panel], side: &str, position: f64) -> Result<(Point, Point)> {
    let exit = exit(panels, side, position)?;
    let bounds = &panels
        .iter()
        .find(|p| p.bounds.contains(exit))
        .context("找不到跨屏边缘所在屏幕")?
        .bounds;
    let mut inside = exit;
    match side {
        "left" => inside.x -= 8.0_f64.min(bounds.width - 1.0),
        "right" => inside.x += 8.0_f64.min(bounds.width - 1.0),
        "top" => inside.y -= 8.0_f64.min(bounds.height - 1.0),
        "bottom" => inside.y += 8.0_f64.min(bounds.height - 1.0),
        _ => anyhow::bail!("未设置跨屏方向"),
    }
    ensure!(
        inside != exit && bounds.contains(inside),
        "屏幕尺寸不足以触发边缘跨屏"
    );
    Ok((inside, exit))
}
/// Place input on the incoming aggregate edge, retaining the crossing fraction.
pub fn entry(panels: &[Panel], side: &str, position: f64) -> Result<Point> {
    ensure!(
        matches!(side, "left" | "right" | "top" | "bottom"),
        "未设置跨屏方向"
    );
    let edge = exit(panels, side, position)?;
    let panel = panels
        .iter()
        .find(|p| p.bounds.contains(edge))
        .context("找不到跨屏落点")?;
    Ok(landing(&panel.bounds, edge, side))
}
pub fn opposite(side: &str) -> &str {
    match side {
        "left" => "right",
        "right" => "left",
        "top" => "bottom",
        "bottom" => "top",
        _ => "off",
    }
}
#[cfg(target_os = "macos")]
pub use mac::cursor;
#[cfg(target_os = "windows")]
pub fn cursor() -> Result<Point> {
    #[repr(C)]
    struct NativePoint {
        x: i32,
        y: i32,
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetCursorPos(p: *mut NativePoint) -> i32;
        fn SetThreadDpiAwarenessContext(context: isize) -> isize;
    }
    unsafe {
        let old = SetThreadDpiAwarenessContext(-4);
        let mut p = NativePoint { x: 0, y: 0 };
        let result = GetCursorPos(&mut p);
        if old != 0 {
            SetThreadDpiAwarenessContext(old);
        }
        ensure!(result != 0, "无法获取鼠标坐标");
        Ok(Point {
            x: p.x as f64,
            y: p.y as f64,
        })
    }
}
#[cfg(target_os = "windows")]
pub fn set_cursor(point: Point, nudge: (i32, i32)) -> Result<()> {
    ensure!(point.x.is_finite() && point.y.is_finite(), "坐标无效");
    #[repr(C)]
    struct NativePoint {
        x: i32,
        y: i32,
    }
    #[repr(C)]
    struct MouseInput {
        dx: i32,
        dy: i32,
        mouse_data: u32,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }
    #[repr(C)]
    struct Input {
        r#type: u32,
        mi: MouseInput,
    }
    #[cfg(target_arch = "x86_64")]
    const _: () = assert!(std::mem::size_of::<Input>() == 40);

    const MOUSEEVENTF_MOVE: u32 = 0x0001;
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetCursorPos(p: *mut NativePoint) -> i32;
        fn SetCursorPos(x: i32, y: i32) -> i32;
        fn SendInput(c_inputs: u32, p_inputs: *const std::ffi::c_void, cb_size: i32) -> u32;
        fn SetThreadDpiAwarenessContext(context: isize) -> isize;
    }

    let target_x = point.x.round() as i32;
    let target_y = point.y.round() as i32;
    unsafe {
        let old = SetThreadDpiAwarenessContext(-4);
        let mut last_ok = false;
        let sent = if nudge != (0, 0) {
            // For edge crossings, settle any cross-monitor / mixed-DPI
            // SetCursorPos inaccuracy 8px *inside* the border first so a retry
            // can never fire after Deskflow's leave() warps the cursor to the
            // screen center (which would inject a +1920px phantom jump).
            let safe_x = target_x - nudge.0.signum() * 8;
            let safe_y = target_y - nudge.1.signum() * 8;
            for _ in 0..3 {
                if SetCursorPos(safe_x, safe_y) == 0 {
                    last_ok = false;
                    break;
                }
                last_ok = true;
                let mut actual = NativePoint { x: 0, y: 0 };
                if GetCursorPos(&mut actual) != 0
                    && (actual.x - safe_x).abs() <= 4
                    && (actual.y - safe_y).abs() <= 4
                {
                    break;
                }
            }
            if last_ok {
                // Let Windows drain any cross-monitor / mixed-DPI move events
                // generated by the jump to `safe_x/safe_y` while Deskflow is
                // still on the host, then take one single non-retried step onto
                // the border. If Deskflow already triggers leave() and warps
                // the cursor back to screen center, skip SendInput and never
                // re-warp to the border.
                std::thread::sleep(std::time::Duration::from_millis(6));
                last_ok = SetCursorPos(target_x, target_y) != 0;
            }
            if last_ok {
                let mut actual = NativePoint { x: 0, y: 0 };
                let still_at_edge = GetCursorPos(&mut actual) != 0
                    && (actual.x - target_x).abs() <= 16
                    && (actual.y - target_y).abs() <= 16;
                if still_at_edge {
                    let input = Input {
                        r#type: 0,
                        mi: MouseInput {
                            dx: nudge.0,
                            dy: nudge.1,
                            mouse_data: 0,
                            dw_flags: MOUSEEVENTF_MOVE,
                            time: 0,
                            dw_extra_info: 0,
                        },
                    };
                    SendInput(
                        1,
                        &input as *const Input as *const std::ffi::c_void,
                        std::mem::size_of::<Input>() as i32,
                    ) == 1
                } else {
                    true
                }
            } else {
                false
            }
        } else {
            // Non-crossing placement: verify via GetCursorPos and retry up to
            // 3 times to handle Windows mixed-DPI monitor boundaries.
            for _ in 0..3 {
                if SetCursorPos(target_x, target_y) == 0 {
                    last_ok = false;
                    break;
                }
                last_ok = true;
                let mut actual = NativePoint { x: 0, y: 0 };
                if GetCursorPos(&mut actual) != 0
                    && (actual.x - target_x).abs() <= 2
                    && (actual.y - target_y).abs() <= 2
                {
                    break;
                }
            }
            if last_ok {
                let input = Input {
                    r#type: 0,
                    mi: MouseInput {
                        dx: 0,
                        dy: 0,
                        mouse_data: 0,
                        dw_flags: MOUSEEVENTF_MOVE,
                        time: 0,
                        dw_extra_info: 0,
                    },
                };
                SendInput(
                    1,
                    &input as *const Input as *const std::ffi::c_void,
                    std::mem::size_of::<Input>() as i32,
                ) == 1
            } else {
                false
            }
        };
        if old != 0 {
            SetThreadDpiAwarenessContext(old);
        }
        ensure!(last_ok && sent, "无法定位 Windows 鼠标");
        Ok(())
    }
}
pub(crate) fn edge_exit_nudge(host_side: &str) -> (i32, i32) {
    match host_side {
        "left" => (2, 0),
        "right" => (-2, 0),
        "top" => (0, 2),
        "bottom" => (0, -2),
        _ => (0, 0),
    }
}
#[cfg(target_os = "windows")]
pub fn inject_transfer_hotkey(host: bool) -> Result<()> {
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct KeybdInput {
        w_vk: u16,
        w_scan: u16,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
        _pad: [u8; 8],
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Input {
        r#type: u32,
        ki: KeybdInput,
    }
    #[cfg(target_arch = "x86_64")]
    const _: () = assert!(std::mem::size_of::<Input>() == 40);

    const INPUT_KEYBOARD: u32 = 1;
    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const VK_F18: u16 = 0x81;
    const VK_F19: u16 = 0x82;
    const EXTRA_TAG: usize = 0x4444_4354;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SendInput(c_inputs: u32, p_inputs: *const std::ffi::c_void, cb_size: i32) -> u32;
    }

    let vk = if host { VK_F18 } else { VK_F19 };
    let inputs = [
        Input {
            r#type: INPUT_KEYBOARD,
            ki: KeybdInput {
                w_vk: vk,
                w_scan: 0,
                dw_flags: 0,
                time: 0,
                dw_extra_info: EXTRA_TAG,
                _pad: [0; 8],
            },
        },
        Input {
            r#type: INPUT_KEYBOARD,
            ki: KeybdInput {
                w_vk: vk,
                w_scan: 0,
                dw_flags: KEYEVENTF_KEYUP,
                time: 0,
                dw_extra_info: EXTRA_TAG,
                _pad: [0; 8],
            },
        },
    ];
    let size = std::mem::size_of::<Input>() as i32;
    let accepted = unsafe { SendInput(2, inputs.as_ptr() as *const std::ffi::c_void, size) };
    if accepted == 2 {
        return Ok(());
    }
    let err = std::io::Error::last_os_error();
    if accepted == 1 {
        unsafe {
            SendInput(1, &inputs[1] as *const Input as *const std::ffi::c_void, size);
        }
    }
    anyhow::bail!("Windows 内部切换快捷键被拒绝（accepted={accepted}/2）：{err}");
}
#[cfg(target_os = "linux")]
pub fn cursor() -> Result<Point> {
    use std::ffi::c_void;
    #[link(name = "X11")]
    unsafe extern "C" {
        fn XOpenDisplay(name: *const i8) -> *mut c_void;
        fn XDefaultRootWindow(display: *mut c_void) -> libc::c_ulong;
        fn XQueryPointer(
            display: *mut c_void,
            window: libc::c_ulong,
            root: *mut libc::c_ulong,
            child: *mut libc::c_ulong,
            root_x: *mut i32,
            root_y: *mut i32,
            win_x: *mut i32,
            win_y: *mut i32,
            mask: *mut u32,
        ) -> i32;
        fn XCloseDisplay(display: *mut c_void) -> i32;
    }
    // Reuse one connection per polling thread. No process spawn at 60 Hz and
    // no shared Xlib connection across Tokio threads.
    struct Connection(*mut c_void);
    impl Drop for Connection {
        fn drop(&mut self) {
            unsafe {
                XCloseDisplay(self.0);
            }
        }
    }
    thread_local! { static DISPLAY: std::cell::RefCell<Option<Connection>> = const { std::cell::RefCell::new(None) }; }
    crate::linux::ensure_x11()?;
    DISPLAY.with(|connection| -> Result<Point> {
        let mut connection = connection.borrow_mut();
        if connection.is_none() {
            let display = unsafe { XOpenDisplay(std::ptr::null()) };
            ensure!(!display.is_null(), "无法读取 X11 鼠标位置");
            *connection = Some(Connection(display));
        }
        let display = connection.as_ref().unwrap().0;
        let (mut root, mut child, mut x, mut y, mut wx, mut wy, mut mask) = (0, 0, 0, 0, 0, 0, 0);
        let ok = unsafe {
            XQueryPointer(
                display,
                XDefaultRootWindow(display),
                &mut root,
                &mut child,
                &mut x,
                &mut y,
                &mut wx,
                &mut wy,
                &mut mask,
            )
        };
        ensure!(ok != 0, "无法读取当前 X11 屏幕的鼠标位置");
        Ok(Point {
            x: x as f64,
            y: y as f64,
        })
    })
}
#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
pub fn cursor() -> Result<Point> {
    anyhow::bail!("不支持的系统")
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn incoming_position_preserves_fraction_and_uses_the_correct_outer_panel() {
        let panels = vec![
            Panel {
                id: "left".into(),
                name: "".into(),
                internal: false,
                bounds: Bounds {
                    x: -1000.0,
                    y: -200.0,
                    width: 1000.0,
                    height: 800.0,
                },
            },
            Panel {
                id: "right".into(),
                name: "".into(),
                internal: false,
                bounds: Bounds {
                    x: 0.0,
                    y: -200.0,
                    width: 2000.0,
                    height: 800.0,
                },
            },
        ];
        for position in [0.25, 0.5, 0.75] {
            for (side, expected) in [
                (
                    "left",
                    Point {
                        x: 1976.0,
                        y: -200.0 + 799.0 * position,
                    },
                ),
                (
                    "right",
                    Point {
                        x: -976.0,
                        y: -200.0 + 799.0 * position,
                    },
                ),
                (
                    "top",
                    Point {
                        x: -1000.0 + 2999.0 * position,
                        y: 576.0,
                    },
                ),
                (
                    "bottom",
                    Point {
                        x: -1000.0 + 2999.0 * position,
                        y: -176.0,
                    },
                ),
            ] {
                assert_eq!(entry(&panels, side, position).unwrap(), expected, "{side}");
            }
        }
        for side in ["left", "right", "top", "bottom"] {
            for position in [0.0, 1.0] {
                let point = entry(&panels, side, position).unwrap();
                assert!(panels.iter().any(|p| p.bounds.contains(point)));
            }
            for invalid in [f64::NAN, f64::INFINITY, -0.1, 1.1] {
                assert!(entry(&panels, side, invalid).is_err());
            }
        }
        assert!(entry(&panels, "off", 0.5).is_err());
        assert!(entry(&[], "left", 0.5).is_err());
    }
    #[test]
    fn seam_preserves_fraction() {
        let b = Bounds {
            x: 0.0,
            y: 0.0,
            width: 1500.0,
            height: 1000.0,
        };
        let f = seam(
            Point {
                x: 1490.0,
                y: 300.0,
            },
            Point {
                x: 1550.0,
                y: 300.0,
            },
            &b,
            "left",
        )
        .unwrap();
        assert!((f - 300.0 / 999.0).abs() < 1e-9);
        assert!(seam(
            Point {
                x: 1500.0,
                y: 300.0
            },
            Point {
                x: 1550.0,
                y: 300.0
            },
            &b,
            "left"
        )
        .is_none());
    }
    #[test]
    fn escape_uses_real_aggregate_edge() {
        let panels = vec![
            Panel {
                id: "a".into(),
                name: "".into(),
                internal: true,
                bounds: Bounds {
                    x: 0.0,
                    y: 0.0,
                    width: 1500.0,
                    height: 1000.0,
                },
            },
            Panel {
                id: "b".into(),
                name: "".into(),
                internal: false,
                bounds: Bounds {
                    x: 1500.0,
                    y: 0.0,
                    width: 1920.0,
                    height: 1080.0,
                },
            },
        ];
        assert_eq!(
            exit(&panels, "left", 0.5).unwrap(),
            Point {
                x: 3419.0,
                y: 539.5
            }
        );
        assert_eq!(
            edge_approach(&panels, "left", 0.5).unwrap(),
            (
                Point {
                    x: 3411.0,
                    y: 539.5
                },
                Point {
                    x: 3419.0,
                    y: 539.5
                }
            )
        );
    }
}
