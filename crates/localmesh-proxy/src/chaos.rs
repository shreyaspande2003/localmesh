use std::time::Duration;

use localmesh_core::ChaosConfig;
use rand::Rng;

/// Compute total chaos delay (fixed latency + uniform jitter) when chaos is enabled.
pub fn sample_delay(chaos: &ChaosConfig) -> Option<Duration> {
    if !chaos.enabled || (chaos.latency_ms == 0 && chaos.jitter_ms == 0) {
        return None;
    }
    let jitter = if chaos.jitter_ms > 0 {
        rand::thread_rng().gen_range(0..=chaos.jitter_ms)
    } else {
        0
    };
    Some(Duration::from_millis((chaos.latency_ms + jitter) as u64))
}

/// Evaluate probabilistic drop/reset injection.
pub fn should_drop(chaos: &ChaosConfig) -> bool {
    if !chaos.enabled || chaos.drop_rate_pct <= 0.0 {
        return false;
    }
    if chaos.drop_rate_pct >= 100.0 {
        return true;
    }
    let roll: f32 = rand::thread_rng().gen_range(0.0..100.0);
    roll < chaos.drop_rate_pct
}

/// Compute pacing sleep duration for an optional KB/s bandwidth ceiling.
pub fn bandwidth_pause(bytes_transferred: usize, chaos: &ChaosConfig) -> Option<Duration> {
    if !chaos.enabled {
        return None;
    }
    let kbps = chaos.bandwidth_kbps?;
    if kbps == 0 || bytes_transferred == 0 {
        return None;
    }
    let bytes_per_sec = (kbps as f64) * 1024.0;
    let secs = (bytes_transferred as f64) / bytes_per_sec;
    let micros = (secs * 1_000_000.0) as u64;
    if micros > 0 {
        Some(Duration::from_micros(micros))
    } else {
        None
    }
}
