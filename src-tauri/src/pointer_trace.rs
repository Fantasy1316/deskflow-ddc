//! Opt-in, bounded cursor diagnostics. No input is injected or intercepted.
//! Engine stdout is already drained by the application. Accept only numeric
//! motion messages, never arbitrary verbose key/button/clipboard messages.
#[cfg(any(feature = "pointer-trace", test))]
use serde_json::Value;

pub(crate) const ENABLED: bool = cfg!(feature = "pointer-trace");

pub(crate) fn engine_line(pid: Option<u32>, line: &str) -> bool {
    #[cfg(feature = "pointer-trace")]
    if let Some((stage, coordinates)) = capture::parse_motion(line) {
        let engine_time = line
            .strip_prefix('[')
            .and_then(|s| s.split_once(']'))
            .and_then(|(s, _)| {
                chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S%.f").ok()
            });
        let details =
            serde_json::json!({"enginePid":pid,"engineLocalTime":engine_time,"values":coordinates});
        if stage == "engine.receivedEntry" {
            capture::mark(stage, details);
        } else {
            capture::record(stage, details);
        }
        return true;
    }
    let _ = (pid, line);
    false
}

#[cfg(windows)]
pub(crate) fn is_motion(line: &str) -> bool {
    #[cfg(feature = "pointer-trace")]
    return capture::parse_motion(line).is_some();
    #[cfg(not(feature = "pointer-trace"))]
    {
        let _ = line;
        false
    }
}

#[cfg(feature = "pointer-trace")]
pub(crate) fn mark(stage: &'static str, details: Value) {
    capture::mark(stage, details);
}

#[cfg(feature = "pointer-trace")]
pub(crate) use capture::{record, running, take};

#[cfg(any(feature = "pointer-trace", test))]
#[cfg_attr(not(feature = "pointer-trace"), allow(dead_code))]
mod capture {
    use super::*;
    use serde_json::json;
    use std::{
        collections::{HashMap, VecDeque},
        sync::{Mutex, OnceLock},
        time::Instant,
    };

    const HISTORY_US: u64 = 500_000;
    const WINDOW_US: u64 = 2_000_000;
    const HISTORY_LIMIT: usize = 512;
    const BATCH_LIMIT: usize = 1024;

    pub(super) fn parse_motion(line: &str) -> Option<(&'static str, Vec<f64>)> {
        static PATTERNS: OnceLock<Vec<(&str, regex::Regex)>> = OnceLock::new();
        let patterns = PATTERNS.get_or_init(|| {
            let n = r"([+-]?\d+(?:\.\d+)?)";
            let peer = r#""?sb-[a-fA-F0-9-]{36}"?"#;
            [
                ("engine.primaryPosition", format!(r"^mouse move {n},{n}$")),
                ("engine.rawDelta", format!(r"^mouse delta {n},{n}$")),
                (
                    "engine.serverPrimary",
                    format!(r"^onMouseMovePrimary {n},{n}$"),
                ),
                (
                    "engine.serverDelta",
                    format!(r"^mouse move on secondary: {n},{n}$"),
                ),
                (
                    "engine.sentPosition",
                    format!(r"^move on {peer} to {n},{n}$"),
                ),
                (
                    "engine.receivedPosition",
                    format!(r"^recv mouse move {n},{n}$"),
                ),
                (
                    "engine.receivedDelta",
                    format!(r"^recv mouse relative move {n},{n}$"),
                ),
                (
                    "engine.receivedEntry",
                    format!(r"^recv enter, {n},{n} \d+ [a-fA-F0-9]+$"),
                ),
                ("engine.clampLeft", format!(r"^clamp to left of {peer}$")),
                ("engine.clampRight", format!(r"^clamp to right of {peer}$")),
                ("engine.clampTop", format!(r"^clamp to top of {peer}$")),
                (
                    "engine.clampBottom",
                    format!(r"^clamp to bottom of {peer}$"),
                ),
            ]
            .into_iter()
            .map(|(stage, pattern)| (stage, regex::Regex::new(&pattern).unwrap()))
            .collect()
        });
        let (_, message) = line.split_once("VERBOSE: ")?;
        for (stage, pattern) in patterns {
            if let Some(m) = pattern.captures(message.trim()) {
                let values: Option<Vec<f64>> =
                    m.iter().skip(1).map(|v| v?.as_str().parse().ok()).collect();
                return Some((stage, values?));
            }
        }
        None
    }

    #[derive(Default)]
    pub(super) struct Buffer {
        enabled: bool,
        deadline: u64,
        sequence: u64,
        history: VecDeque<(u64, Value)>,
        pending: Vec<Value>,
        dropped: u64,
        thinned: u64,
        burst_left: usize,
        last: HashMap<&'static str, u64>,
    }
    impl Buffer {
        fn push(&mut self, value: Value) {
            if self.pending.len() < BATCH_LIMIT {
                self.pending.push(value);
            } else {
                self.dropped += 1;
            }
        }
        fn event(&mut self, now: u64, stage: &'static str, details: Value) -> Value {
            self.sequence += 1;
            json!({"atMicros":now,"sequence":self.sequence,"stage":stage,"details":details})
        }
        fn record(&mut self, now: u64, stage: &'static str, details: Value) {
            if !self.enabled {
                return;
            }
            // Preserve the first burst. Thereafter sample each stage at most
            // every 4ms so high-polling mice cannot saturate disk or control IPC.
            let in_window = now <= self.deadline && self.deadline != 0;
            if in_window
                && self.burst_left == 0
                && self
                    .last
                    .get(stage)
                    .is_some_and(|last| now.saturating_sub(*last) < 4000)
            {
                self.thinned += 1;
                return;
            }
            if in_window {
                self.burst_left = self.burst_left.saturating_sub(1);
            }
            self.last.insert(stage, now);
            let value = self.event(now, stage, details);
            if in_window {
                self.push(value);
            } else {
                while self
                    .history
                    .front()
                    .is_some_and(|(at, _)| now.saturating_sub(*at) > HISTORY_US)
                {
                    self.history.pop_front();
                }
                if self.history.len() == HISTORY_LIMIT {
                    self.history.pop_front();
                }
                self.history.push_back((now, value));
            }
        }
        fn mark(&mut self, now: u64, stage: &'static str, details: Value) {
            if !self.enabled {
                return;
            }
            while let Some((at, value)) = self.history.pop_front() {
                if now.saturating_sub(at) <= HISTORY_US {
                    self.push(value);
                }
            }
            self.deadline = now.saturating_add(WINDOW_US);
            self.burst_left = 64;
            self.last.clear();
            let value = self.event(now, stage, details);
            self.push(value);
        }
        fn take(&mut self) -> Option<Value> {
            if self.pending.is_empty() && self.dropped == 0 && self.thinned == 0 {
                return None;
            }
            Some(
                json!({"samples":std::mem::take(&mut self.pending),"dropped":std::mem::take(&mut self.dropped),"thinned":std::mem::take(&mut self.thinned)}),
            )
        }
    }
    fn shared() -> &'static (Instant, String, Mutex<Buffer>) {
        static BUFFER: OnceLock<(Instant, String, Mutex<Buffer>)> = OnceLock::new();
        BUFFER.get_or_init(|| {
            (
                Instant::now(),
                chrono::Utc::now().to_rfc3339(),
                Mutex::new(Buffer::default()),
            )
        })
    }
    fn with_buffer<T>(f: impl FnOnce(&mut Buffer, u64) -> T) -> T {
        let (clock, _, buffer) = shared();
        let mut buffer = buffer.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut buffer, clock.elapsed().as_micros() as u64)
    }
    pub(crate) fn running(enabled: bool) {
        // Compile the fixed parser at startup, before the user crosses an edge.
        let _ = parse_motion("VERBOSE: mouse delta +0,+0");
        with_buffer(|b, _| {
            if b.enabled != enabled {
                b.enabled = enabled;
                b.history.clear();
                b.last.clear();
                b.deadline = 0;
            }
        });
    }
    pub(crate) fn record(stage: &'static str, details: Value) {
        with_buffer(|b, now| b.record(now, stage, details));
    }
    pub(crate) fn mark(stage: &'static str, details: Value) {
        with_buffer(|b, now| b.mark(now, stage, details));
    }
    pub(crate) fn take() -> Option<Value> {
        let mut batch = with_buffer(|b, _| b.take())?;
        batch["clockStartedUtc"] = shared().1.clone().into();
        Some(batch)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn numeric_motion_allowlist_rejects_keys_buttons_clipboard_and_suffixes() {
            for message in [
                "mouse delta +1920,-3",
                "mouse move +3271.000000,+600.000000",
                "recv mouse move 1919,40",
                "recv enter, 0,40 7 0000",
                "move on sb-00000000-0000-0000-0000-000000000000 to 1919,40",
            ] {
                assert!(
                    parse_motion(&format!("[2026-11-20T10:44:18] VERBOSE: {message}")).is_some(),
                    "{message}"
                );
            }
            for message in [
                "onKeyDown id=65",
                "recv mouse down id=1",
                "recv mouse wheel +0,+1",
                "clipboard data",
                "recv mouse move 10,20 secret",
                "mouse delta NaN,1",
            ] {
                assert!(parse_motion(&format!("VERBOSE: {message}")).is_none());
            }
        }
        #[test]
        fn records_only_bounded_pre_and_post_crossing_windows() {
            let mut b = Buffer::default();
            b.record(1, "cursor", json!([1, 2]));
            assert!(b.take().is_none());
            b.enabled = true;
            b.record(1, "cursor", json!([1, 2]));
            b.record(600_000, "cursor", json!([3, 4]));
            assert!(b.take().is_none());
            b.mark(700_000, "cross", Value::Null);
            b.record(800_000, "cursor", json!([5, 6]));
            let batch = b.take().unwrap();
            assert_eq!(batch["samples"].as_array().unwrap().len(), 3);
            assert_eq!(batch["samples"][0]["details"], json!([3, 4]));
            b.record(2_800_000, "cursor", Value::Null);
            assert!(b.take().is_none());
        }
        #[test]
        fn flood_is_bounded_and_reported_instead_of_blocking() {
            let mut b = Buffer {
                enabled: true,
                ..Default::default()
            };
            for n in 1..20_000 {
                b.record(n, "engine.rawDelta", json!([n, 0]));
            }
            assert_eq!(b.history.len(), HISTORY_LIMIT);
            b.mark(20_000, "cross", Value::Null);
            for n in 0..2000 {
                b.mark(20_001 + n, "cross", Value::Null);
            }
            let batch = b.take().unwrap();
            assert_eq!(batch["samples"].as_array().unwrap().len(), BATCH_LIMIT);
            assert!(batch["dropped"].as_u64().unwrap() > 0);
        }
        #[test]
        fn first_motion_after_crossing_is_not_thinned_by_pre_crossing_motion() {
            let mut b = Buffer {
                enabled: true,
                ..Default::default()
            };
            for n in 1..100 {
                b.record(n, "engine.rawDelta", json!([1, 0]));
            }
            b.mark(100, "cross", Value::Null);
            b.record(101, "engine.rawDelta", json!([1920, 0]));
            let batch = b.take().unwrap();
            assert_eq!(
                batch["samples"].as_array().unwrap().last().unwrap()["details"],
                json!([1920, 0])
            );
            assert_eq!(batch["thinned"], 0);
        }
    }
}
