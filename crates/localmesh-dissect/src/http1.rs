use std::collections::VecDeque;

use localmesh_core::{EventStatus, ProtocolKind, WireEvent};

#[derive(Debug)]
struct PendingHttp {
    started_us: u64,
    request_line: String,
    request_preview: String,
    bytes_in: usize,
}

/// Stateful HTTP/1.1 keep-alive dissector.
#[derive(Debug)]
pub struct Http1Dissector {
    edge_id: String,
    protocol: ProtocolKind,
    client_buf: Vec<u8>,
    server_buf: Vec<u8>,
    pending: VecDeque<PendingHttp>,
}

impl Http1Dissector {
    pub fn new(edge_id: String, protocol: ProtocolKind) -> Self {
        Self {
            edge_id,
            protocol,
            client_buf: Vec::with_capacity(4096),
            server_buf: Vec::with_capacity(4096),
            pending: VecDeque::new(),
        }
    }

    pub fn push_client_bytes(&mut self, chunk: &[u8], now_us: u64) -> Vec<WireEvent> {
        self.client_buf.extend_from_slice(chunk);
        while let Some((consumed, first_line, preview)) = try_take_http_message(&self.client_buf) {
            self.client_buf.drain(..consumed);
            self.pending.push_back(PendingHttp {
                started_us: now_us,
                request_line: first_line,
                request_preview: preview,
                bytes_in: consumed,
            });
        }
        Vec::new()
    }

    pub fn push_server_bytes(
        &mut self,
        chunk: &[u8],
        now_us: u64,
        now_unix_ms: u64,
    ) -> Vec<WireEvent> {
        let mut events = Vec::new();
        self.server_buf.extend_from_slice(chunk);

        while let Some((consumed, status_line, preview)) = try_take_http_message(&self.server_buf) {
            self.server_buf.drain(..consumed);
            if let Some(req) = self.pending.pop_front() {
                let duration_us = now_us.saturating_sub(req.started_us);
                let code = status_line
                    .split_whitespace()
                    .nth(1)
                    .and_then(|s| s.parse::<u16>().ok())
                    .unwrap_or(200);

                let status = if code >= 500 {
                    EventStatus::Error(status_line.clone())
                } else if duration_us > 100_000 {
                    EventStatus::SlowWarn
                } else {
                    EventStatus::Ok
                };

                events.push(WireEvent {
                    id: 0,
                    edge_id: self.edge_id.clone(),
                    protocol: self.protocol,
                    timestamp_ms: now_unix_ms,
                    duration_us,
                    summary: format!("{} -> {}", req.request_line, code),
                    status,
                    bytes_in: req.bytes_in,
                    bytes_out: consumed,
                    request_preview: req.request_preview,
                    response_preview: preview,
                });
            }
        }
        events
    }
}

fn try_take_http_message(buf: &[u8]) -> Option<(usize, String, String)> {
    let hdr_end = buf.windows(4).position(|w| w == b"\r\n\r\n")?;
    let headers_str = std::str::from_utf8(&buf[..hdr_end]).ok()?;
    let first_line = headers_str.lines().next().unwrap_or("").trim().to_string();

    let content_len = headers_str
        .lines()
        .find_map(|line| {
            let (name, val) = line.split_once(':')?;
            if name.trim().eq_ignore_ascii_case("content-length") {
                val.trim().parse::<usize>().ok()
            } else {
                None
            }
        })
        .unwrap_or(0);

    let total_len = hdr_end + 4 + content_len;
    if buf.len() < total_len {
        return None;
    }

    let preview_cap = total_len.min(16 * 1024);
    let preview = String::from_utf8_lossy(&buf[..preview_cap]).into_owned();
    Some((total_len, first_line, preview))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_keepalive_http_pair_and_503_status() {
        let mut d = Http1Dissector::new("frontend->api".into(), ProtocolKind::Http1);
        let req = b"POST /checkout HTTP/1.1\r\nContent-Length: 9\r\n\r\n{\"id\":42}";
        d.push_client_bytes(req, 100);

        let resp = b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 4\r\n\r\nbusy";
        let evs = d.push_server_bytes(resp, 3_100, 1000);
        assert_eq!(evs.len(), 1);
        assert!(matches!(evs[0].status, EventStatus::Error(_)));
        assert!(evs[0].summary.contains("503"));
    }
}
