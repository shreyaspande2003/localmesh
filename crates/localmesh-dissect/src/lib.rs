pub mod http1;
pub mod pgwire;
pub mod resp;

use localmesh_core::{EventStatus, ProtocolKind, WireEvent};

use http1::Http1Dissector;
use pgwire::PgWireDissector;
use resp::RespDissector;

/// Streaming wire dissector multiplexing HTTP/1.1, PostgreSQL pgwire v3,
/// Redis RESP2/RESP3, and Raw TCP connections.
#[derive(Debug)]
pub enum ConnectionDissector {
    Http1(Http1Dissector),
    Postgres(PgWireDissector),
    Redis(RespDissector),
    RawTcp {
        edge_id: String,
        bytes_in: usize,
        bytes_out: usize,
    },
}

impl ConnectionDissector {
    pub fn new(edge_id: String, protocol: ProtocolKind) -> Self {
        match protocol {
            ProtocolKind::Http1 | ProtocolKind::WebSocket => {
                Self::Http1(Http1Dissector::new(edge_id, protocol))
            }
            ProtocolKind::Postgres => Self::Postgres(PgWireDissector::new(edge_id)),
            ProtocolKind::Redis => Self::Redis(RespDissector::new(edge_id)),
            ProtocolKind::RawTcp => Self::RawTcp {
                edge_id,
                bytes_in: 0,
                bytes_out: 0,
            },
        }
    }

    pub fn tap_client_to_upstream(
        &mut self,
        chunk: &[u8],
        now_us: u64,
        now_unix_ms: u64,
    ) -> Vec<WireEvent> {
        match self {
            Self::Http1(d) => d.push_client_bytes(chunk, now_us),
            Self::Postgres(d) => d.push_client_bytes(chunk, now_us, now_unix_ms),
            Self::Redis(d) => d.push_client_bytes(chunk, now_us),
            Self::RawTcp { bytes_in, .. } => {
                *bytes_in += chunk.len();
                Vec::new()
            }
        }
    }

    pub fn tap_upstream_to_client(
        &mut self,
        chunk: &[u8],
        now_us: u64,
        now_unix_ms: u64,
    ) -> Vec<WireEvent> {
        match self {
            Self::Http1(d) => d.push_server_bytes(chunk, now_us, now_unix_ms),
            Self::Postgres(d) => d.push_server_bytes(chunk, now_us, now_unix_ms),
            Self::Redis(d) => d.push_server_bytes(chunk, now_us, now_unix_ms),
            Self::RawTcp { bytes_out, .. } => {
                *bytes_out += chunk.len();
                Vec::new()
            }
        }
    }

    pub fn finalize_summary(self, duration_us: u64, now_unix_ms: u64) -> Option<WireEvent> {
        match self {
            Self::RawTcp {
                edge_id,
                bytes_in,
                bytes_out,
            } => Some(WireEvent {
                id: 0,
                edge_id,
                protocol: ProtocolKind::RawTcp,
                timestamp_ms: now_unix_ms,
                duration_us,
                summary: format!("TCP stream ({bytes_in}B in / {bytes_out}B out)"),
                status: EventStatus::Ok,
                bytes_in,
                bytes_out,
                request_preview: String::new(),
                response_preview: String::new(),
            }),
            _ => None,
        }
    }
}
