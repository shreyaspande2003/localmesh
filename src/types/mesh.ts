export type ProtocolKind = "http1" | "web_socket" | "postgres" | "redis" | "raw_tcp";

export interface ChaosConfig {
  enabled: boolean;
  latency_ms: number;
  jitter_ms: number;
  drop_rate_pct: number;
  bandwidth_kbps: number | null;
  sever_connection: boolean;
}

export interface EventStatus {
  kind: "ok" | "slow_warn" | "error";
  detail?: string;
}

export interface WireEvent {
  id: number;
  edge_id: string;
  protocol: ProtocolKind;
  timestamp_ms: number;
  duration_us: number;
  summary: string;
  status: EventStatus;
  bytes_in: number;
  bytes_out: number;
  request_preview: string;
  response_preview: string;
}

export interface NodeSnapshot {
  id: string;
  label: string;
  protocol: ProtocolKind;
  addr: string;
}

export interface EdgeSnapshot {
  id: string;
  source_id: string;
  target_id: string;
  protocol: ProtocolKind;
  rps: number;
  p50_ms: number;
  p95_ms: number;
  error_rate_pct: number;
  chaos: ChaosConfig;
}

export interface TopologySnapshot {
  nodes: NodeSnapshot[];
  edges: EdgeSnapshot[];
  recent_events: WireEvent[];
}

export interface ProxyRouteConfig {
  id: string;
  source_label: string;
  target_label: string;
  listen_addr: string;
  upstream_addr: string;
  protocol: ProtocolKind;
  chaos: ChaosConfig;
}
