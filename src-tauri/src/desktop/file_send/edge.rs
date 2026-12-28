//! Screen-edge file drag watcher: opens the floating file-send panel right at
//! the configured cross-screen edge when the user drags files to that edge.
use super::*;
use crate::pointer::{Bounds, Panel as DisplayPanel, Point};
use std::time::Instant;

const EDGE_MARGIN_PX: f64 = 6.0;
const POLL_INTERVAL: Duration = Duration::from_millis(80);
#[cfg(target_os = "macos")]
const EDGE_DWELL: Duration = Duration::from_millis(140);
#[cfg(not(target_os = "macos"))]
const EDGE_DWELL: Duration = Duration::from_millis(180);
const DISMISS_COOLDOWN: Duration = Duration::from_millis(1500);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Edge {
    Left,
    Right,
    Top,
    Bottom,
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct EdgeAnchor {
    pub edge: Edge,
    pub cursor: Point,
    pub bounds: Bounds,
}

/// Returns the local outgoing screen edge that faces the peer when edge file
/// drop is enabled and the session is ready for file transfers.
pub(super) fn active_edge(snapshot: &Snapshot) -> Option<Edge> {
    if !snapshot.config.edge_file_drop || availability(snapshot).1.is_some() {
        return None;
    }
    let host_side = if snapshot.config.role == "host" {
        snapshot.config.layout_side.as_str()
    } else {
        snapshot
            .session_layout
            .as_ref()
            .map(|l| l.host_side.as_str())
            .unwrap_or("off")
    };
    outgoing_edge(host_side, snapshot.config.role == "host")
}

fn outgoing_edge(host_side: &str, is_host: bool) -> Option<Edge> {
    match (host_side, is_host) {
        // Host is on the left: Host exits Right, Client exits Left.
        ("left", true) | ("right", false) => Some(Edge::Right),
        // Host is on the right: Host exits Left, Client exits Right.
        ("right", true) | ("left", false) => Some(Edge::Left),
        // Host is on top: Host exits Bottom, Client exits Top.
        ("top", true) | ("bottom", false) => Some(Edge::Bottom),
        // Host is on bottom: Host exits Top, Client exits Bottom.
        ("bottom", true) | ("top", false) => Some(Edge::Top),
        _ => None,
    }
}

/// Checks if `cursor` is on the outer `edge` of its current display and NOT
/// bordering another local display on that same side (avoiding false triggers
/// when dragging files between two local monitors).
pub(super) fn hit_edge(cursor: Point, displays: &[DisplayPanel], edge: Edge) -> Option<EdgeAnchor> {
    let current = displays.iter().find(|d| d.bounds.contains(cursor))?;
    let b = &current.bounds;
    let at_edge = match edge {
        Edge::Left => cursor.x <= b.x + EDGE_MARGIN_PX,
        Edge::Right => cursor.x >= b.x + b.width - EDGE_MARGIN_PX,
        Edge::Top => cursor.y <= b.y + EDGE_MARGIN_PX,
        Edge::Bottom => cursor.y >= b.y + b.height - EDGE_MARGIN_PX,
    };
    if !at_edge {
        return None;
    }
    let probe = match edge {
        Edge::Left => Point {
            x: b.x - 10.0,
            y: cursor.y,
        },
        Edge::Right => Point {
            x: b.x + b.width + 10.0,
            y: cursor.y,
        },
        Edge::Top => Point {
            x: cursor.x,
            y: b.y - 10.0,
        },
        Edge::Bottom => Point {
            x: cursor.x,
            y: b.y + b.height + 10.0,
        },
    };
    if displays
        .iter()
        .any(|other| other.id != current.id && other.bounds.contains(probe))
    {
        return None;
    }
    Some(EdgeAnchor {
        edge,
        cursor,
        bounds: b.clone(),
    })
}

/// Computes the top-left origin for the floating drop panel snapped to `edge`
/// near `cursor`, clamped inside `bounds`.
pub(super) fn panel_origin_for_edge(
    bounds: &Bounds,
    cursor: Point,
    edge: Edge,
    width: f64,
    height: f64,
    gap: f64,
) -> (f64, f64) {
    let min_x = bounds.x + gap;
    let max_x = (bounds.x + bounds.width - width - gap).max(min_x);
    let min_y = bounds.y + gap;
    let max_y = (bounds.y + bounds.height - height - gap).max(min_y);
    let clamp = |v: f64, lo: f64, hi: f64| v.clamp(lo, hi);
    match edge {
        Edge::Left => (min_x, clamp(cursor.y - height / 2.0, min_y, max_y)),
        Edge::Right => (max_x, clamp(cursor.y - height / 2.0, min_y, max_y)),
        Edge::Top => (clamp(cursor.x - width / 2.0, min_x, max_x), min_y),
        Edge::Bottom => (clamp(cursor.x - width / 2.0, min_x, max_x), max_y),
    }
}

#[cfg(target_os = "macos")]
fn drag_candidate_active() -> bool {
    super::macos::primary_button_down()
}

#[cfg(windows)]
fn drag_candidate_active() -> bool {
    use windows_sys::Win32::UI::{
        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON},
        WindowsAndMessaging::{GetGUIThreadInfo, GUITHREADINFO, GUI_INMOVESIZE},
    };
    unsafe {
        if GetAsyncKeyState(VK_LBUTTON as i32) >= 0 {
            return false;
        }
        // Skip when the user is moving or resizing a normal window (Aero Snap).
        let mut info: GUITHREADINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
        if GetGUIThreadInfo(0, &mut info) != 0 && (info.flags & GUI_INMOVESIZE) != 0 {
            return false;
        }
        true
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn drag_candidate_active() -> bool {
    false
}

pub(super) fn spawn_watcher(app: tauri::AppHandle) {
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = app;
        return;
    }

    #[cfg(any(target_os = "macos", windows))]
    tauri::async_runtime::spawn(async move {
        let runtime = app.state::<Arc<Runtime>>().inner().clone();
        let mut interval = tokio::time::interval(POLL_INTERVAL);
        let mut edge_since: Option<Instant> = None;
        loop {
            tokio::select! {
                _ = runtime.shutdown.cancelled() => break,
                _ = interval.tick() => {}
            }
            if app.state::<ExitState>().requested() {
                break;
            }
            if !drag_candidate_active() {
                edge_since = None;
                continue;
            }
            let panel_busy_or_visible = {
                let panel = app.state::<Panel>();
                let cooled_down = panel
                    .last_dismissed
                    .lock()
                    .unwrap()
                    .is_some_and(|t| t.elapsed() < DISMISS_COOLDOWN);
                let visible = app
                    .get_webview_window(LABEL)
                    .is_some_and(|w| w.is_visible().unwrap_or(false));
                cooled_down || visible || panel.sending.load(Ordering::Acquire)
            };
            if panel_busy_or_visible {
                edge_since = None;
                continue;
            }
            let snapshot = runtime.snapshot().await;
            let Some(edge) = active_edge(&snapshot) else {
                edge_since = None;
                continue;
            };
            let Ok(cursor) = crate::pointer::cursor() else {
                edge_since = None;
                continue;
            };
            let Some(anchor) = hit_edge(cursor, &snapshot.cursor_displays, edge) else {
                edge_since = None;
                continue;
            };
            let started = *edge_since.get_or_insert_with(Instant::now);
            if started.elapsed() < EDGE_DWELL {
                continue;
            }
            edge_since = None;
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if handle.state::<ExitState>().requested() {
                    return;
                }
                #[cfg(target_os = "macos")]
                if !super::macos::is_dragging_files() {
                    return;
                }
                open_at_edge(&handle, anchor);
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn active_edge_matches_host_and_client_outgoing_sides() {
        assert_eq!(outgoing_edge("left", true), Some(Edge::Right));
        assert_eq!(outgoing_edge("left", false), Some(Edge::Left));
        assert_eq!(outgoing_edge("right", true), Some(Edge::Left));
        assert_eq!(outgoing_edge("right", false), Some(Edge::Right));
        assert_eq!(outgoing_edge("top", true), Some(Edge::Bottom));
        assert_eq!(outgoing_edge("top", false), Some(Edge::Top));
        assert_eq!(outgoing_edge("bottom", true), Some(Edge::Top));
        assert_eq!(outgoing_edge("bottom", false), Some(Edge::Bottom));
        assert_eq!(outgoing_edge("off", true), None);
        assert_eq!(outgoing_edge("off", false), None);
    }

    #[test]
    fn hit_edge_skips_internal_seam_between_two_local_monitors() {
        let displays = vec![
            DisplayPanel {
                id: "left".into(),
                name: "Built-in".into(),
                internal: true,
                bounds: Bounds {
                    x: 0.0,
                    y: 0.0,
                    width: 1512.0,
                    height: 982.0,
                },
            },
            DisplayPanel {
                id: "right".into(),
                name: "External".into(),
                internal: false,
                bounds: Bounds {
                    x: 1512.0,
                    y: 0.0,
                    width: 1920.0,
                    height: 1080.0,
                },
            },
        ];
        // Right edge of left monitor touches right monitor -> must NOT trigger.
        assert!(hit_edge(Point { x: 1510.0, y: 400.0 }, &displays, Edge::Right).is_none());
        // Outer right edge of right monitor -> MUST trigger.
        let hit = hit_edge(Point { x: 3430.0, y: 500.0 }, &displays, Edge::Right).unwrap();
        assert_eq!(hit.edge, Edge::Right);
        assert_eq!(hit.bounds.x, 1512.0);
    }

    #[test]
    fn panel_origin_clamps_inside_display_work_area() {
        let bounds = Bounds {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };
        let (rx, ry) = panel_origin_for_edge(
            &bounds,
            Point { x: 1918.0, y: 50.0 },
            Edge::Right,
            380.0,
            356.0,
            12.0,
        );
        assert_eq!(rx, 1920.0 - 380.0 - 12.0);
        assert_eq!(ry, 12.0);

        let (lx, ly) = panel_origin_for_edge(
            &bounds,
            Point { x: 2.0, y: 540.0 },
            Edge::Left,
            380.0,
            356.0,
            12.0,
        );
        assert_eq!(lx, 12.0);
        assert_eq!(ly, 540.0 - 178.0);
    }
}
