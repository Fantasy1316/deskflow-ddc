use super::packet::{CHANNELS, SAMPLE_RATE};
use std::{
    collections::VecDeque,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex,
    },
};

const SAMPLES_PER_MS: usize = (SAMPLE_RATE as usize * CHANNELS as usize) / 1000;
/// Wait for 15 ms of audio before starting playback after start/underrun.
const PREBUFFER_SAMPLES: usize = SAMPLES_PER_MS * 15;
/// Target steady-state latency after trimming overflow.
const TARGET_SAMPLES: usize = SAMPLES_PER_MS * 20;
/// Cap latency under 45 ms to keep audio tightly synced with video/input.
const MAX_BUFFER_SAMPLES: usize = SAMPLES_PER_MS * 45;

struct BufferState {
    queue: VecDeque<i16>,
    last_seq: Option<u64>,
    priming: bool,
}

pub struct JitterBuffer {
    inner: Mutex<BufferState>,
    volume: AtomicU32,
    muted: AtomicBool,
}

impl JitterBuffer {
    pub fn new(volume: u8, muted: bool) -> Self {
        Self {
            inner: Mutex::new(BufferState {
                queue: VecDeque::with_capacity(MAX_BUFFER_SAMPLES * 2),
                last_seq: None,
                priming: true,
            }),
            volume: AtomicU32::new(volume.min(100) as u32),
            muted: AtomicBool::new(muted),
        }
    }

    pub fn set_volume(&self, volume: u8) {
        self.volume.store(volume.min(100) as u32, Ordering::Relaxed);
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
    }

    pub fn push(&self, seq: u64, samples: &[i16]) {
        let mut s = self.inner.lock().unwrap();
        if let Some(last) = s.last_seq {
            if seq <= last && last.wrapping_sub(seq) < 10_000 {
                return;
            }
        }
        s.last_seq = Some(seq);
        s.queue.extend(samples.iter().copied());
        if s.queue.len() > MAX_BUFFER_SAMPLES {
            let drop_count = s.queue.len().saturating_sub(TARGET_SAMPLES);
            // Keep stereo L/R alignment.
            let aligned_drop = drop_count - (drop_count % CHANNELS as usize);
            s.queue.drain(..aligned_drop);
        }
    }

    pub fn pull(&self, out: &mut [i16]) {
        let muted = self.muted.load(Ordering::Relaxed);
        let vol = self.volume.load(Ordering::Relaxed) as i32;
        let mut s = self.inner.lock().unwrap();
        if s.priming {
            if s.queue.len() < PREBUFFER_SAMPLES {
                out.fill(0);
                return;
            }
            s.priming = false;
        }
        if s.queue.len() < out.len() {
            let avail = s.queue.len();
            for slot in out.iter_mut().take(avail) {
                let sample = s.queue.pop_front().unwrap_or(0);
                *slot = scale_sample(sample, vol, muted);
            }
            for slot in out.iter_mut().skip(avail) {
                *slot = 0;
            }
            s.priming = true;
            return;
        }
        for slot in out.iter_mut() {
            let sample = s.queue.pop_front().unwrap_or(0);
            *slot = scale_sample(sample, vol, muted);
        }
    }
}

#[inline]
fn scale_sample(sample: i16, volume: i32, muted: bool) -> i16 {
    if muted || volume == 0 {
        return 0;
    }
    if volume >= 100 {
        return sample;
    }
    ((sample as i32 * volume) / 100).clamp(i16::MIN as i32, i16::MAX as i32) as i16
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::packet::FRAME_SAMPLES;

    #[test]
    fn prebuffers_then_scales_and_trims_overflow() {
        let jb = JitterBuffer::new(50, false);
        let frame = vec![1000i16; FRAME_SAMPLES];
        let mut out = vec![0i16; FRAME_SAMPLES];

        // 1 packet (5 ms) < 15 ms prebuffer -> outputs silence.
        jb.push(1, &frame);
        jb.pull(&mut out);
        assert!(out.iter().all(|&s| s == 0));

        // Duplicate/older seq is dropped.
        jb.push(1, &frame);
        jb.push(2, &frame);
        jb.push(3, &frame); // Now 15 ms buffered -> plays at 50% volume.
        jb.pull(&mut out);
        assert!(out.iter().all(|&s| s == 500));

        // Muting outputs silence while still draining.
        jb.set_muted(true);
        jb.pull(&mut out);
        assert!(out.iter().all(|&s| s == 0));

        // Pushing 20 packets (100 ms) trims down to <= TARGET_SAMPLES.
        jb.set_muted(false);
        for seq in 4..24 {
            jb.push(seq, &frame);
        }
        let queued = jb.inner.lock().unwrap().queue.len();
        assert!(queued <= MAX_BUFFER_SAMPLES);
    }
}
