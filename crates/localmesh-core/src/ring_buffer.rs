use std::collections::{HashMap, VecDeque};

use crate::model::{EdgeSnapshot, EventStatus, ProxyRouteConfig, WireEvent};

/// Default upper bound on retained events in memory (< 40 MB budget).
pub const MAX_BUFFERED_EVENTS: usize = 5_000;
/// Maximum payload preview size in bytes (16 KB) to protect memory on large bodies.
pub const MAX_PREVIEW_BYTES: usize = 16 * 1024;

/// Rolling in-memory ring buffer storing recent wire events and per-edge latency stats.
#[derive(Debug)]
pub struct TelemetryBuffer {
    capacity: usize,
    events: VecDeque<WireEvent>,
    next_id: u64,
}

impl Default for TelemetryBuffer {
    fn default() -> Self {
        Self::new(MAX_BUFFERED_EVENTS)
    }
}

impl TelemetryBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            events: VecDeque::with_capacity(capacity.min(MAX_BUFFERED_EVENTS)),
            next_id: 1,
        }
    }

    /// Push a wire event, evicting the oldest event when full.
    pub fn push(&mut self, mut event: WireEvent) -> u64 {
        let assigned_id = self.next_id;
        self.next_id += 1;
        event.id = assigned_id;
        truncate_in_place(&mut event.request_preview, MAX_PREVIEW_BYTES);
        truncate_in_place(&mut event.response_preview, MAX_PREVIEW_BYTES);

        if self.events.len() == self.capacity {
            self.events.pop_front();
        }
        self.events.push_back(event);
        assigned_id
    }

    pub fn recent(&self, limit: usize) -> Vec<WireEvent> {
        self.events.iter().rev().take(limit).cloned().collect()
    }

    /// Compute rolling edge metrics over events within `window_ms` of `now_ms`.
    pub fn compute_edge_snapshots(
        &self,
        routes: &[ProxyRouteConfig],
        now_ms: u64,
        window_ms: u64,
    ) -> Vec<EdgeSnapshot> {
        let cutoff = now_ms.saturating_sub(window_ms);
        let mut grouped: HashMap<&str, Vec<&WireEvent>> = HashMap::new();
        for ev in self.events.iter().filter(|e| e.timestamp_ms >= cutoff) {
            grouped.entry(ev.edge_id.as_str()).or_default().push(ev);
        }

        let window_secs = (window_ms.max(1) as f32) / 1000.0;

        routes
            .iter()
            .map(|route| {
                let bucket = grouped.get(route.id.as_str());
                let (rps, p50_ms, p95_ms, error_rate_pct) = match bucket {
                    None => (0.0, 0.0, 0.0, 0.0),
                    Some(evs) if evs.is_empty() => (0.0, 0.0, 0.0, 0.0),
                    Some(evs) => {
                        let mut durations_ms: Vec<f32> =
                            evs.iter().map(|e| e.duration_us as f32 / 1000.0).collect();
                        durations_ms.sort_by(|a, b| a.total_cmp(b));

                        let errors = evs
                            .iter()
                            .filter(|e| matches!(e.status, EventStatus::Error(_)))
                            .count();

                        (
                            evs.len() as f32 / window_secs,
                            percentile(&durations_ms, 0.50),
                            percentile(&durations_ms, 0.95),
                            (errors as f32 / evs.len() as f32) * 100.0,
                        )
                    }
                };

                EdgeSnapshot {
                    id: route.id.clone(),
                    source_id: route.source_label.clone(),
                    target_id: route.target_label.clone(),
                    protocol: route.protocol,
                    rps,
                    p50_ms,
                    p95_ms,
                    error_rate_pct,
                    chaos: route.chaos.clone(),
                }
            })
            .collect()
    }
}

fn percentile(sorted: &[f32], q: f32) -> f32 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() - 1) as f32 * q).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

fn truncate_in_place(text: &mut String, max_bytes: usize) {
    if text.len() <= max_bytes {
        return;
    }
    let mut end = max_bytes;
    while !text.is_char_boundary(end) && end > 0 {
        end -= 1;
    }
    text.truncate(end);
    text.push_str("\n...[truncated at 16 KB]");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ProtocolKind;

    #[test]
    fn evicts_oldest_at_capacity() {
        let mut buf = TelemetryBuffer::new(2);
        for idx in 0..3 {
            buf.push(WireEvent {
                id: 0,
                edge_id: "api->pg".into(),
                protocol: ProtocolKind::Postgres,
                timestamp_ms: 1000 + idx,
                duration_us: 1200,
                summary: format!("SELECT {idx}"),
                status: EventStatus::Ok,
                bytes_in: 12,
                bytes_out: 24,
                request_preview: String::new(),
                response_preview: String::new(),
            });
        }
        let recent = buf.recent(10);
        assert_eq!(recent.len(), 2);
        assert_eq!(recent[0].summary, "SELECT 2");
        assert_eq!(recent[1].summary, "SELECT 1");
    }
}
