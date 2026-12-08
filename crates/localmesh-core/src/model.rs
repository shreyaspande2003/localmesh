use serde::{Deserialize, Serialize};

/// Supported V1 wire protocols decoded by LocalMesh.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProtocolKind {
    Http1,
    WebSocket,
    Postgres,
    Redis,
    RawTcp,
}

/// Fault-injection configuration attached to a proxy route/edge.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ChaosConfig {
    pub enabled: bool,
    /// Fixed delay injected before forwarding frames.
    pub latency_ms: u32,
    /// Random +/- variance applied on top of latency_ms.
    pub jitter_ms: u32,
    /// Percentage (0.0..=100.0) chance of dropping/resetting a connection or request.
    pub drop_rate_pct: f32,
    /// Optional upstream/downstream bandwidth cap in KB/s.
    pub bandwidth_kbps: Option<u32>,
    /// Immediate blackhole / TCP reset kill-switch.
    pub sever_connection: bool,
}

impl Default for ChaosConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            latency_ms: 0,
            jitter_ms: 0,
            drop_rate_pct: 0.0,
            bandwidth_kbps: None,
            sever_connection: false,
        }
    }
}

/// Health classification for a decoded wire event.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "detail")]
pub enum EventStatus {
    Ok,
    SlowWarn,
    Error(String),
}

/// Single decoded request/query/command observed on an edge.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WireEvent {
    pub id: u64,
    pub edge_id: String,
    pub protocol: ProtocolKind,
    pub timestamp_ms: u64,
    pub duration_us: u64,
    pub summary: String,
    pub status: EventStatus,
    pub bytes_in: usize,
    pub bytes_out: usize,
    pub request_preview: String,
    pub response_preview: String,
}

/// User-configured or auto-discovered proxy route between two local endpoints.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProxyRouteConfig {
    pub id: String,
    pub source_label: String,
    pub target_label: String,
    pub listen_addr: String,
    pub upstream_addr: String,
    pub protocol: ProtocolKind,
    pub chaos: ChaosConfig,
}

/// Aggregated service node state pushed to the 60 FPS Canvas renderer.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NodeSnapshot {
    pub id: String,
    pub label: String,
    pub protocol: ProtocolKind,
    pub addr: String,
}

/// Aggregated edge metrics pushed to the 60 FPS Canvas renderer.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EdgeSnapshot {
    pub id: String,
    pub source_id: String,
    pub target_id: String,
    pub protocol: ProtocolKind,
    pub rps: f32,
    pub p50_ms: f32,
    pub p95_ms: f32,
    pub error_rate_pct: f32,
    pub chaos: ChaosConfig,
}

/// Complete 60 Hz UI snapshot from Rust core.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TopologySnapshot {
    pub nodes: Vec<NodeSnapshot>,
    pub edges: Vec<EdgeSnapshot>,
    pub recent_events: Vec<WireEvent>,
}
