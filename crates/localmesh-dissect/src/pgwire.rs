use std::collections::{HashMap, VecDeque};

use localmesh_core::{EventStatus, ProtocolKind, WireEvent};

const SSL_REQUEST_CODE: u32 = 80_877_103;

#[derive(Debug)]
struct PendingQuery {
    started_us: u64,
    sql: String,
    bytes_in: usize,
}

/// Stateful PostgreSQL Wire Protocol v3 streaming dissector.
#[derive(Debug)]
pub struct PgWireDissector {
    edge_id: String,
    client_buf: Vec<u8>,
    server_buf: Vec<u8>,
    startup_done: bool,
    prepared: HashMap<String, String>,
    last_bound_sql: String,
    pending: VecDeque<PendingQuery>,
    pending_rows: usize,
}

impl PgWireDissector {
    pub fn new(edge_id: String) -> Self {
        Self {
            edge_id,
            client_buf: Vec::with_capacity(4096),
            server_buf: Vec::with_capacity(4096),
            startup_done: false,
            prepared: HashMap::new(),
            last_bound_sql: String::new(),
            pending: VecDeque::new(),
            pending_rows: 0,
        }
    }

    pub fn push_client_bytes(
        &mut self,
        chunk: &[u8],
        now_us: u64,
        now_unix_ms: u64,
    ) -> Vec<WireEvent> {
        let mut events = Vec::new();
        self.client_buf.extend_from_slice(chunk);

        loop {
            if !self.startup_done {
                if self.client_buf.len() < 8 {
                    break;
                }
                let len = u32::from_be_bytes([
                    self.client_buf[0],
                    self.client_buf[1],
                    self.client_buf[2],
                    self.client_buf[3],
                ]) as usize;
                let code = u32::from_be_bytes([
                    self.client_buf[4],
                    self.client_buf[5],
                    self.client_buf[6],
                    self.client_buf[7],
                ]);
                if len == 8 && code == SSL_REQUEST_CODE {
                    self.client_buf.drain(..8);
                    continue;
                }
                if !(8..=1024 * 1024).contains(&len) {
                    self.startup_done = true;
                    break;
                }
                if self.client_buf.len() < len {
                    break;
                }
                let payload = self.client_buf.drain(..len).collect::<Vec<u8>>();
                self.startup_done = true;
                let params = parse_kv_cstring(&payload[8..]);
                events.push(WireEvent {
                    id: 0,
                    edge_id: self.edge_id.clone(),
                    protocol: ProtocolKind::Postgres,
                    timestamp_ms: now_unix_ms,
                    duration_us: 0,
                    summary: format!("Startup ({params})"),
                    status: EventStatus::Ok,
                    bytes_in: len,
                    bytes_out: 0,
                    request_preview: params,
                    response_preview: String::new(),
                });
                continue;
            }

            if self.client_buf.len() < 5 {
                break;
            }
            let tag = self.client_buf[0] as char;
            let body_len = u32::from_be_bytes([
                self.client_buf[1],
                self.client_buf[2],
                self.client_buf[3],
                self.client_buf[4],
            ]) as usize;
            if !(4..=16 * 1024 * 1024).contains(&body_len) {
                self.client_buf.clear();
                break;
            }
            let total_len = 1 + body_len;
            if self.client_buf.len() < total_len {
                break;
            }

            let frame = self.client_buf.drain(..total_len).collect::<Vec<u8>>();
            let body = &frame[5..];

            match tag {
                'Q' => {
                    let sql = read_cstring(body).trim().to_string();
                    self.pending.push_back(PendingQuery {
                        started_us: now_us,
                        sql,
                        bytes_in: total_len,
                    });
                }
                'P' => {
                    let (stmt, rest) = split_cstring(body);
                    let sql = read_cstring(rest).trim().to_string();
                    self.prepared.insert(stmt.to_string(), sql);
                }
                'B' => {
                    let (_portal, rest) = split_cstring(body);
                    let stmt = read_cstring(rest);
                    self.last_bound_sql = self
                        .prepared
                        .get(stmt)
                        .cloned()
                        .unwrap_or_else(|| format!("EXECUTE {stmt}"));
                }
                'E' => {
                    let sql = if self.last_bound_sql.is_empty() {
                        "EXECUTE (prepared)".to_string()
                    } else {
                        self.last_bound_sql.clone()
                    };
                    self.pending.push_back(PendingQuery {
                        started_us: now_us,
                        sql,
                        bytes_in: total_len,
                    });
                }
                _ => {}
            }
        }

        events
    }

    pub fn push_server_bytes(
        &mut self,
        chunk: &[u8],
        now_us: u64,
        now_unix_ms: u64,
    ) -> Vec<WireEvent> {
        let mut events = Vec::new();
        self.server_buf.extend_from_slice(chunk);

        loop {
            // Handle single-byte SSL response ('N' or 'S') before normal framing
            if self.server_buf.len() == 1
                && (self.server_buf[0] == b'N' || self.server_buf[0] == b'S')
            {
                self.server_buf.drain(..1);
                break;
            }
            if self.server_buf.len() < 5 {
                break;
            }
            let tag = self.server_buf[0] as char;
            let body_len = u32::from_be_bytes([
                self.server_buf[1],
                self.server_buf[2],
                self.server_buf[3],
                self.server_buf[4],
            ]) as usize;
            if !(4..=16 * 1024 * 1024).contains(&body_len) {
                self.server_buf.clear();
                break;
            }
            let total_len = 1 + body_len;
            if self.server_buf.len() < total_len {
                break;
            }

            let frame = self.server_buf.drain(..total_len).collect::<Vec<u8>>();
            let body = &frame[5..];

            match tag {
                'D' => {
                    self.pending_rows += 1;
                }
                'C' => {
                    let cmd_tag = read_cstring(body).to_string();
                    let rows = std::mem::take(&mut self.pending_rows);
                    if let Some(q) = self.pending.pop_front() {
                        let duration_us = now_us.saturating_sub(q.started_us);
                        let status = if duration_us > 100_000 {
                            EventStatus::SlowWarn
                        } else {
                            EventStatus::Ok
                        };
                        events.push(WireEvent {
                            id: 0,
                            edge_id: self.edge_id.clone(),
                            protocol: ProtocolKind::Postgres,
                            timestamp_ms: now_unix_ms,
                            duration_us,
                            summary: truncate(&q.sql, 120),
                            status,
                            bytes_in: q.bytes_in,
                            bytes_out: total_len,
                            request_preview: q.sql,
                            response_preview: format!("{cmd_tag} ({rows} rows)"),
                        });
                    }
                }
                'E' => {
                    let err_msg = parse_pg_error(body);
                    self.pending_rows = 0;
                    let q = self.pending.pop_front();
                    let (sql, bytes_in, duration_us) = match q {
                        Some(p) => (p.sql, p.bytes_in, now_us.saturating_sub(p.started_us)),
                        None => ("pgwire error".to_string(), 0, 0),
                    };
                    events.push(WireEvent {
                        id: 0,
                        edge_id: self.edge_id.clone(),
                        protocol: ProtocolKind::Postgres,
                        timestamp_ms: now_unix_ms,
                        duration_us,
                        summary: format!("ERROR: {}", truncate(&sql, 90)),
                        status: EventStatus::Error(err_msg.clone()),
                        bytes_in,
                        bytes_out: total_len,
                        request_preview: sql,
                        response_preview: err_msg,
                    });
                }
                _ => {}
            }
        }

        events
    }
}

fn read_cstring(slice: &[u8]) -> &str {
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    std::str::from_utf8(&slice[..end]).unwrap_or("")
}

fn split_cstring(slice: &[u8]) -> (&str, &[u8]) {
    match slice.iter().position(|&b| b == 0) {
        Some(pos) => (
            std::str::from_utf8(&slice[..pos]).unwrap_or(""),
            &slice[pos + 1..],
        ),
        None => (std::str::from_utf8(slice).unwrap_or(""), &[]),
    }
}

fn parse_kv_cstring(mut slice: &[u8]) -> String {
    let mut pairs = Vec::new();
    while !slice.is_empty() {
        let (k, rest) = split_cstring(slice);
        if k.is_empty() {
            break;
        }
        let (v, rest2) = split_cstring(rest);
        pairs.push(format!("{k}={v}"));
        slice = rest2;
    }
    pairs.join(", ")
}

fn parse_pg_error(mut slice: &[u8]) -> String {
    let mut severity = "";
    let mut code = "";
    let mut message = "";
    while !slice.is_empty() {
        let field_type = slice[0] as char;
        if field_type == '\0' {
            break;
        }
        let (val, rest) = split_cstring(&slice[1..]);
        match field_type {
            'S' | 'V' => severity = val,
            'C' => code = val,
            'M' => message = val,
            _ => {}
        }
        slice = rest;
    }
    format!("{severity} [{code}]: {message}").trim().to_string()
}

fn truncate(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(tag: u8, payload: &[u8]) -> Vec<u8> {
        let mut out = Vec::with_capacity(5 + payload.len());
        out.push(tag);
        out.extend_from_slice(&((4 + payload.len()) as u32).to_be_bytes());
        out.extend_from_slice(payload);
        out
    }

    #[test]
    fn decodes_simple_query_and_command_complete() {
        let mut d = PgWireDissector::new("api->postgres".into());
        // Startup packet: len(17) + protocol 3.0 + "user\0dev\0\0"
        let mut startup = Vec::new();
        let body = b"\x00\x03\x00\x00user\0dev\0\0";
        startup.extend_from_slice(&((4 + body.len()) as u32).to_be_bytes());
        startup.extend_from_slice(body);
        let evs = d.push_client_bytes(&startup, 100, 1000);
        assert_eq!(evs.len(), 1);
        assert!(evs[0].summary.contains("user=dev"));

        let q = frame(b'Q', b"SELECT * FROM users WHERE id = 42;\0");
        assert!(d.push_client_bytes(&q[..6], 500, 1000).is_empty());
        assert!(d.push_client_bytes(&q[6..], 500, 1000).is_empty());

        let c = frame(b'C', b"SELECT 1\0");
        let resp_evs = d.push_server_bytes(&c, 4_800, 1001);
        assert_eq!(resp_evs.len(), 1);
        assert_eq!(resp_evs[0].duration_us, 4_300);
        assert_eq!(resp_evs[0].summary, "SELECT * FROM users WHERE id = 42;");
        assert!(resp_evs[0].response_preview.contains("SELECT 1"));
    }

    #[test]
    fn decodes_extended_query_and_error_response() {
        let mut d = PgWireDissector::new("api->postgres".into());
        d.startup_done = true;

        let parse = frame(b'P', b"s1\0SELECT * FROM missing_tbl\0\x00\x00");
        let bind = frame(b'B', b"\0s1\0\x00\x00\x00\x00\x00\x00");
        let exec = frame(b'E', b"\0\x00\x00\x00\x00");
        d.push_client_bytes(&parse, 100, 1000);
        d.push_client_bytes(&bind, 110, 1000);
        d.push_client_bytes(&exec, 120, 1000);

        let err = frame(
            b'E',
            b"SERROR\0C42P01\0Mrelation \"missing_tbl\" does not exist\0\0",
        );
        let resp_evs = d.push_server_bytes(&err, 2_120, 1002);
        assert_eq!(resp_evs.len(), 1);
        assert!(matches!(resp_evs[0].status, EventStatus::Error(_)));
        assert!(resp_evs[0].response_preview.contains("42P01"));
    }
}
