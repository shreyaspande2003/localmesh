use std::collections::VecDeque;

use localmesh_core::{EventStatus, ProtocolKind, WireEvent};

#[derive(Debug)]
struct PendingCommand {
    started_us: u64,
    command: String,
    raw_preview: String,
    bytes_in: usize,
}

/// Stateful Redis RESP2/RESP3 streaming dissector supporting pipelined commands.
#[derive(Debug)]
pub struct RespDissector {
    edge_id: String,
    client_buf: Vec<u8>,
    server_buf: Vec<u8>,
    pending: VecDeque<PendingCommand>,
}

impl RespDissector {
    pub fn new(edge_id: String) -> Self {
        Self {
            edge_id,
            client_buf: Vec::with_capacity(4096),
            server_buf: Vec::with_capacity(4096),
            pending: VecDeque::new(),
        }
    }

    pub fn push_client_bytes(&mut self, chunk: &[u8], now_us: u64) -> Vec<WireEvent> {
        self.client_buf.extend_from_slice(chunk);
        while let Some((consumed, formatted)) = parse_resp_value(&self.client_buf) {
            let raw =
                String::from_utf8_lossy(&self.client_buf[..consumed.min(16 * 1024)]).into_owned();
            self.client_buf.drain(..consumed);
            self.pending.push_back(PendingCommand {
                started_us: now_us,
                command: formatted,
                raw_preview: raw,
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

        while let Some((consumed, formatted)) = parse_resp_value(&self.server_buf) {
            self.server_buf.drain(..consumed);
            if let Some(cmd) = self.pending.pop_front() {
                let duration_us = now_us.saturating_sub(cmd.started_us);
                let is_err = formatted.starts_with("ERR:") || formatted.starts_with('-');
                let status = if is_err {
                    EventStatus::Error(formatted.clone())
                } else if duration_us > 10_000 {
                    EventStatus::SlowWarn
                } else {
                    EventStatus::Ok
                };

                events.push(WireEvent {
                    id: 0,
                    edge_id: self.edge_id.clone(),
                    protocol: ProtocolKind::Redis,
                    timestamp_ms: now_unix_ms,
                    duration_us,
                    summary: cmd.command.chars().take(120).collect(),
                    status,
                    bytes_in: cmd.bytes_in,
                    bytes_out: consumed,
                    request_preview: cmd.raw_preview,
                    response_preview: formatted,
                });
            }
        }
        events
    }
}

/// Returns `(bytes_consumed, human_summary)` if a complete RESP2/RESP3 frame is buffered.
fn parse_resp_value(buf: &[u8]) -> Option<(usize, String)> {
    if buf.is_empty() {
        return None;
    }
    let crlf = find_crlf(buf)?;
    let line = std::str::from_utf8(&buf[1..crlf]).ok()?;
    let prefix = buf[0] as char;

    match prefix {
        '+' | ':' | '_' | '#' | ',' => Some((crlf + 2, format!("{prefix}{line}"))),
        '-' | '!' => Some((crlf + 2, format!("ERR: {line}"))),
        '$' => {
            let len: isize = line.parse().ok()?;
            if len < 0 {
                return Some((crlf + 2, "(nil)".to_string()));
            }
            let len = len as usize;
            let start = crlf + 2;
            let end = start + len;
            if buf.len() < end + 2 {
                return None;
            }
            let text = String::from_utf8_lossy(&buf[start..end]).into_owned();
            Some((end + 2, text))
        }
        '*' | '%' | '~' => {
            let count: isize = line.parse().ok()?;
            if count < 0 {
                return Some((crlf + 2, "(nil array)".to_string()));
            }
            let item_count = if prefix == '%' { count * 2 } else { count } as usize;
            let mut cursor = crlf + 2;
            let mut parts = Vec::with_capacity(item_count.min(16));
            for _ in 0..item_count {
                let (used, item) = parse_resp_value(&buf[cursor..])?;
                cursor += used;
                if parts.len() < 16 {
                    parts.push(item);
                }
            }
            Some((cursor, parts.join(" ")))
        }
        _ => {
            // Inline command fallback (e.g., PING\r\n)
            let full = std::str::from_utf8(&buf[..crlf]).ok()?.trim().to_string();
            Some((crlf + 2, full))
        }
    }
}

fn find_crlf(buf: &[u8]) -> Option<usize> {
    buf.windows(2).position(|w| w == b"\r\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_pipelined_resp_commands_in_fifo_order() {
        let mut d = RespDissector::new("api->redis".into());
        let cmds =
            b"*2\r\n$3\r\nGET\r\n$7\r\nuser:42\r\n*3\r\n$3\r\nSET\r\n$4\r\nflag\r\n$2\r\nok\r\n";
        d.push_client_bytes(&cmds[..12], 100);
        d.push_client_bytes(&cmds[12..], 100);

        let replies = b"$9\r\nalice_pro\r\n+OK\r\n";
        let evs = d.push_server_bytes(replies, 1_300, 2000);
        assert_eq!(evs.len(), 2);
        assert_eq!(evs[0].summary, "GET user:42");
        assert_eq!(evs[0].response_preview, "alice_pro");
        assert_eq!(evs[1].summary, "SET flag ok");
        assert_eq!(evs[1].response_preview, "+OK");
    }
}
