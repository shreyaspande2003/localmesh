import { create } from "zustand";
import type { LicenseStatus } from "../components/LicenseModal";
import type {
  ChaosConfig,
  EdgeSnapshot,
  NodeSnapshot,
  ProtocolKind,
  ProxyRouteConfig,
  TopologySnapshot,
  WireEvent,
} from "../types/mesh";

const DEFAULT_CHAOS: ChaosConfig = {
  enabled: false,
  latency_ms: 0,
  jitter_ms: 0,
  drop_rate_pct: 0,
  bandwidth_kbps: null,
  sever_connection: false,
};

const DEMO_NODES: NodeSnapshot[] = [
  { id: "frontend", label: "Frontend :3000", protocol: "http1", addr: "127.0.0.1:3000" },
  { id: "api", label: "API Service :8080", protocol: "http1", addr: "127.0.0.1:8080" },
  { id: "auth", label: "Auth :8081", protocol: "http1", addr: "127.0.0.1:8081" },
  { id: "postgres", label: "Postgres :5432", protocol: "postgres", addr: "127.0.0.1:5432" },
  { id: "redis", label: "Redis :6379", protocol: "redis", addr: "127.0.0.1:6379" },
];

const DEMO_EDGES: EdgeSnapshot[] = [
  {
    id: "frontend->api",
    source_id: "frontend",
    target_id: "api",
    protocol: "http1",
    rps: 18.4,
    p50_ms: 14,
    p95_ms: 34,
    error_rate_pct: 0,
    chaos: { ...DEFAULT_CHAOS },
  },
  {
    id: "api->auth",
    source_id: "api",
    target_id: "auth",
    protocol: "http1",
    rps: 9.2,
    p50_ms: 8,
    p95_ms: 21,
    error_rate_pct: 0,
    chaos: { ...DEFAULT_CHAOS },
  },
  {
    id: "api->postgres",
    source_id: "api",
    target_id: "postgres",
    protocol: "postgres",
    rps: 24.6,
    p50_ms: 4.2,
    p95_ms: 19.5,
    error_rate_pct: 0,
    chaos: { ...DEFAULT_CHAOS },
  },
  {
    id: "api->redis",
    source_id: "api",
    target_id: "redis",
    protocol: "redis",
    rps: 41.0,
    p50_ms: 1.1,
    p95_ms: 3.8,
    error_rate_pct: 0,
    chaos: { ...DEFAULT_CHAOS },
  },
];

const DEMO_SAMPLES: Record<
  string,
  Array<{ summary: string; req: string; resp: string; baseUs: number }>
> = {
  "frontend->api": [
    {
      summary: "GET /api/v1/orders?limit=20",
      req: "GET /api/v1/orders?limit=20 HTTP/1.1\nHost: api:8080\nAccept: application/json",
      resp: 'HTTP/1.1 200 OK\nContent-Type: application/json\n\n{"orders": 20, "cached": true}',
      baseUs: 16_400,
    },
    {
      summary: "POST /api/v1/checkout",
      req: 'POST /api/v1/checkout HTTP/1.1\nHost: api:8080\n\n{"cart_id":"c_91a","total":4900}',
      resp: 'HTTP/1.1 201 Created\n\n{"status":"paid"}',
      baseUs: 29_200,
    },
  ],
  "api->auth": [
    {
      summary: "POST /verify-jwt",
      req: "POST /verify-jwt HTTP/1.1\nAuthorization: Bearer eyJhbG...",
      resp: 'HTTP/1.1 200 OK\n\n{"sub":"usr_42","role":"admin"}',
      baseUs: 9_100,
    },
  ],
  "api->postgres": [
    {
      summary: "SELECT id, email, plan FROM users WHERE id = $1",
      req: "Parse/Bind/Execute:\nSELECT id, email, plan FROM users WHERE id = $1 -- [$1 = 42]",
      resp: "DataRow (1 row) -> CommandComplete SELECT 1",
      baseUs: 4_800,
    },
    {
      summary: "SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25",
      req: "SimpleQuery ('Q'):\nSELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC LIMIT 25;",
      resp: "DataRow (18 rows) -> CommandComplete SELECT 18",
      baseUs: 14_200,
    },
  ],
  "api->redis": [
    {
      summary: "GET session:usr_42",
      req: "*2\r\n$3\r\nGET\r\n$14\r\nsession:usr_42\r\n",
      resp: '$42\r\n{"uid":42,"tier":"pro"}\r\n',
      baseUs: 1_200,
    },
    {
      summary: "SETEX rate:127.0.0.1 60 14",
      req: "*4\r\n$5\r\nSETEX\r\n$14\r\nrate:127.0.0.1\r\n$2\r\n60\r\n$2\r\n14\r\n",
      resp: "+OK\r\n",
      baseUs: 950,
    },
  ],
};

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function chaosIsActive(chaos: ChaosConfig): boolean {
  return chaos.enabled && (
    chaos.sever_connection || chaos.latency_ms > 0 || chaos.jitter_ms > 0 ||
    chaos.drop_rate_pct > 0 || (chaos.bandwidth_kbps ?? 0) > 0
  );
}

export interface RuntimeEndpoint {
  runtime: string;
  uri: string;
  detected: boolean;
}

export interface DiscoveredComposeService {
  name: string;
  ports: string[];
  inferred_protocol: ProtocolKind;
}

export interface DiscoveredLocalPort {
  port: number;
  addr: string;
  label: string;
  inferred_protocol: ProtocolKind;
  pid: number | null;
}

interface MeshState {
  mode: "demo" | "live";
  nodes: NodeSnapshot[];
  edges: EdgeSnapshot[];
  events: WireEvent[];
  selectedEdgeId: string | null;
  paused: boolean;
  nextEventId: number;
  license: LicenseStatus;
  runtimes: RuntimeEndpoint[];
  sandboxBusy: boolean;
  snapshotInFlight: boolean;
  errorMessage: string | null;
  clearError: () => void;
  selectEdge: (edgeId: string | null) => void;
  togglePaused: () => void;
  setMode: (mode: "demo" | "live") => void;
  updateChaos: (edgeId: string, chaos: ChaosConfig) => Promise<void>;
  addRoute: (route: Omit<ProxyRouteConfig, "chaos">) => Promise<void>;
  removeRoute: (routeId: string) => Promise<void>;
  startLocalSandbox: () => Promise<void>;
  loadRuntimes: () => Promise<void>;
  discoverLocalPorts: () => Promise<DiscoveredLocalPort[]>;
  inspectComposeYaml: (yaml: string) => Promise<DiscoveredComposeService[]>;
  loadLicense: () => Promise<void>;
  activateLicense: (key: string) => Promise<void>;
  deactivateLicense: () => Promise<void>;
  tick: () => Promise<void>;
}

export const useMeshStore = create<MeshState>((set, get) => ({
  // Always open in Demo Stack so first-launch users see an alive service map immediately
  // instead of a blank screen before attaching a repo.
  mode: "demo",
  nodes: DEMO_NODES,
  edges: DEMO_EDGES,
  events: [],
  selectedEdgeId: "api->postgres",
  paused: false,
  nextEventId: 1,
  runtimes: [],
  sandboxBusy: false,
  snapshotInFlight: false,
  errorMessage: null,
  license: {
    tier: "free",
    key_masked: null,
    instance_id: null,
    device_id: "browser-preview",
    activated_at_ms: null,
    offline_verified: true,
  },

  clearError: () => set({ errorMessage: null }),
  selectEdge: (edgeId) => set({ selectedEdgeId: edgeId }),
  togglePaused: () => set((s) => ({ paused: !s.paused })),
  setMode: (mode) => {
    const stoppingLiveRoutes = mode === "demo" && get().mode === "live" && isTauriRuntime();
    set({
      mode,
      nodes: mode === "demo" ? DEMO_NODES : [],
      edges: mode === "demo" ? DEMO_EDGES : [],
      events: [],
      selectedEdgeId: mode === "demo" ? "api->postgres" : null,
    });
    if (stoppingLiveRoutes) {
      void (async () => {
        try {
          const routes = await tauriInvoke<ProxyRouteConfig[]>("list_routes");
          await Promise.all(routes.map((route) => tauriInvoke("remove_route", { routeId: route.id })));
        } catch (error) {
          set({ errorMessage: `Could not stop all live routes: ${errorText(error)}` });
        }
      })();
    }
    if (mode === "live") {
      void get().loadRuntimes();
      void get().tick();
    }
  },

  startLocalSandbox: async () => {
    set({ sandboxBusy: true });
    try {
      if (isTauriRuntime()) {
        await tauriInvoke<string[]>("start_local_sandbox");
        set({ mode: "live", selectedEdgeId: "local-web->sandbox-api" });
        await get().tick();
      } else {
        set({
          mode: "live",
          nodes: DEMO_NODES,
          edges: DEMO_EDGES,
          selectedEdgeId: "api->postgres",
        });
      }
    } catch (error) {
      set({ errorMessage: `Could not start the local sandbox: ${errorText(error)}` });
    } finally {
      set({ sandboxBusy: false });
    }
  },

  loadRuntimes: async () => {
    if (!isTauriRuntime()) {
      set({
        runtimes: [
          { runtime: "Docker Desktop (Windows)", uri: "//./pipe/docker_engine", detected: false },
          { runtime: "Docker Desktop (Unix)", uri: "/var/run/docker.sock", detected: false },
        ],
      });
      return;
    }
    try {
      const list = await tauriInvoke<RuntimeEndpoint[]>("list_runtime_endpoints");
      set({ runtimes: list });
    } catch (error) {
      set({ errorMessage: `Runtime discovery failed: ${errorText(error)}` });
    }
  },

  inspectComposeYaml: async (yaml) => {
    if (isTauriRuntime()) {
      return tauriInvoke<DiscoveredComposeService[]>("inspect_compose_yaml", { yaml });
    }
    // Lightweight browser fallback parser when previewing in Vite
    const lines = yaml.split(/\r?\n/);
    const out: DiscoveredComposeService[] = [];
    let inServices = false;
    let cur: DiscoveredComposeService | null = null;
    for (const raw of lines) {
      const t = raw.trim();
      if (!t || t.startsWith("#")) continue;
      const indent = raw.length - raw.trimStart().length;
      if (indent === 0) {
        if (cur) out.push(cur);
        cur = null;
        inServices = t.startsWith("services:");
        continue;
      }
      if (inServices && indent === 2 && t.endsWith(":")) {
        if (cur) out.push(cur);
        const name = t.slice(0, -1);
        const low = name.toLowerCase();
        cur = {
          name,
          ports: [],
          inferred_protocol: low.includes("postgres") || low === "pg" ? "postgres" : low.includes("redis") ? "redis" : "http1",
        };
      } else if (cur && t.startsWith("-") && /\d+:\d+/.test(t)) {
        cur.ports.push(t.replace(/^-/, "").trim().replace(/['"]/g, ""));
      }
    }
    if (cur) out.push(cur);
    return out;
  },

  discoverLocalPorts: async () => {
    if (isTauriRuntime()) {
      return await tauriInvoke<DiscoveredLocalPort[]>("discover_local_ports");
    }
    return [
      { port: 3000, addr: "127.0.0.1:3000", label: "web-dev-3000", inferred_protocol: "http1", pid: 4102 },
      { port: 8080, addr: "127.0.0.1:8080", label: "api-8080", inferred_protocol: "http1", pid: 4188 },
      { port: 5432, addr: "127.0.0.1:5432", label: "postgres-5432", inferred_protocol: "postgres", pid: 5012 },
      { port: 6379, addr: "127.0.0.1:6379", label: "redis-6379", inferred_protocol: "redis", pid: 5044 },
    ];
  },

  loadLicense: async () => {
    if (!isTauriRuntime()) return;
    try {
      const status = await tauriInvoke<LicenseStatus>("get_license_status");
      set({ license: status });
    } catch (error) {
      set({ errorMessage: `Could not load the license status: ${errorText(error)}` });
    }
  },

  activateLicense: async (key) => {
    if (!isTauriRuntime()) {
      throw new Error("License activation runs inside the native LocalMesh desktop app.");
    }
    const status = await tauriInvoke<LicenseStatus>("activate_license", { licenseKey: key });
    set({ license: status });
  },

  deactivateLicense: async () => {
    if (!isTauriRuntime()) return;
    try {
      const status = await tauriInvoke<LicenseStatus>("deactivate_license");
      set({ license: status });
    } catch (error) {
      set({ errorMessage: `Could not deactivate the license: ${errorText(error)}` });
      throw error;
    }
  },

  updateChaos: async (edgeId, chaos) => {
    const { mode, license, edges } = get();
    if (license.tier !== "pro" && chaosIsActive(chaos) && edges.some(
      (edge) => edge.id !== edgeId && chaosIsActive(edge.chaos),
    )) {
      set({ errorMessage: "The Free plan supports one active chaos rule. Disable the other rule or activate LocalMesh Pro." });
      return;
    }
    const previousChaos = get().edges.find((e) => e.id === edgeId)?.chaos;
    set((s) => ({
      edges: s.edges.map((e) => (e.id === edgeId ? { ...e, chaos } : e)),
    }));
    if (mode === "live" && isTauriRuntime()) {
      try {
        await tauriInvoke("update_chaos", { routeId: edgeId, chaos });
      } catch (error) {
        if (previousChaos) {
          set((s) => ({
            edges: s.edges.map((e) =>
              e.id === edgeId ? { ...e, chaos: previousChaos } : e,
            ),
            errorMessage: `Could not update the fault rule: ${errorText(error)}`,
          }));
        } else {
          set({ errorMessage: `Could not update the fault rule: ${errorText(error)}` });
        }
      }
    }
  },

  addRoute: async (route) => {
    const fullRoute: ProxyRouteConfig = { ...route, chaos: { ...DEFAULT_CHAOS } };
    if (isTauriRuntime()) {
      const wasLive = get().mode === "live";
      if (!wasLive) {
        set({
          mode: "live",
          nodes: [],
          edges: [],
          events: [],
          selectedEdgeId: null,
        });
      }
      try {
        await tauriInvoke("add_route", { route: fullRoute });
        set({ selectedEdgeId: route.id });
        await get().tick();
        return;
      } catch (error) {
        if (!wasLive) {
          set({
            mode: "demo",
            nodes: DEMO_NODES,
            edges: DEMO_EDGES,
            events: [],
            selectedEdgeId: "api->postgres",
          });
        }
        throw error;
      }
    }

    set((s) => {
      const hasSrc = s.nodes.some((n) => n.id === route.source_label);
      const hasDst = s.nodes.some((n) => n.id === route.target_label);
      const nextNodes = [...s.nodes];
      if (!hasSrc) {
        nextNodes.push({
          id: route.source_label,
          label: route.source_label,
          protocol: route.protocol,
          addr: route.listen_addr,
        });
      }
      if (!hasDst) {
        nextNodes.push({
          id: route.target_label,
          label: route.target_label,
          protocol: route.protocol,
          addr: route.upstream_addr,
        });
      }
      const nextEdge: EdgeSnapshot = {
        id: route.id,
        source_id: route.source_label,
        target_id: route.target_label,
        protocol: route.protocol,
        rps: 6.5,
        p50_ms: 8,
        p95_ms: 18,
        error_rate_pct: 0,
        chaos: { ...DEFAULT_CHAOS },
      };
      return {
        nodes: nextNodes,
        edges: [...s.edges.filter((e) => e.id !== route.id), nextEdge],
        selectedEdgeId: route.id,
      };
    });
  },

  removeRoute: async (routeId) => {
    if (!isTauriRuntime()) {
      set((s) => ({
        edges: s.edges.filter((edge) => edge.id !== routeId),
        events: s.events.filter((event) => event.edge_id !== routeId),
        selectedEdgeId: s.selectedEdgeId === routeId ? null : s.selectedEdgeId,
      }));
      return;
    }

    try {
      await tauriInvoke("remove_route", { routeId });
      const snapshot = await tauriInvoke<TopologySnapshot>("get_snapshot");
      const nextEdgeId = snapshot.edges.some((edge) => edge.id === get().selectedEdgeId)
        ? get().selectedEdgeId
        : snapshot.edges[0]?.id ?? null;
      set({
        nodes: snapshot.nodes,
        edges: snapshot.edges,
        events: snapshot.recent_events,
        selectedEdgeId: nextEdgeId,
      });
    } catch (error) {
      set({ errorMessage: `Could not stop the proxy route: ${errorText(error)}` });
    }
  },

  tick: async () => {
    const { mode, paused, edges, nextEventId } = get();
    if (mode === "live" && isTauriRuntime()) {
      if (get().snapshotInFlight) return;
      set({ snapshotInFlight: true });
      try {
        const snap = await tauriInvoke<TopologySnapshot>("get_snapshot");
        if (get().mode !== "live") return;
        set({
          nodes: snap.nodes,
          edges: snap.edges,
          events: get().paused ? get().events : snap.recent_events,
        });
      } catch (error) {
        set({ errorMessage: `Live capture failed: ${errorText(error)}` });
      } finally {
        set({ snapshotInFlight: false });
      }
      return;
    }

    // Demo stack simulator tick (~3-4 synthetic events/sec reflecting live chaos sliders)
    const edge = edges[Math.floor(Math.random() * edges.length)];
    if (!edge) return;

    const samples = DEMO_SAMPLES[edge.id] ?? [
      {
        summary: `${edge.protocol.toUpperCase()} request`,
        req: "PING",
        resp: "PONG",
        baseUs: 6_000,
      },
    ];
    const sample = samples[Math.floor(Math.random() * samples.length)];

    const chaos = edge.chaos;
    const isSevered = chaos.enabled && chaos.sever_connection;
    const dropped =
      isSevered ||
      (chaos.enabled && chaos.drop_rate_pct > 0 && Math.random() * 100 < chaos.drop_rate_pct);

    const addedDelayUs =
      chaos.enabled && !isSevered
        ? (chaos.latency_ms + Math.floor(Math.random() * (chaos.jitter_ms + 1))) * 1000
        : 0;
    const transferredBytes = sample.req.length + sample.resp.length;
    const bandwidthDelayUs =
      chaos.enabled && chaos.bandwidth_kbps
        ? Math.ceil((transferredBytes / (chaos.bandwidth_kbps * 1024)) * 1_000_000)
        : 0;

    const duration_us = isSevered ? 400 : sample.baseUs + addedDelayUs + bandwidthDelayUs;
    const status: WireEvent["status"] = dropped
      ? {
          kind: "error",
          detail: isSevered ? "TCP RST (Severed by Chaos)" : "Injected TCP reset / dropped connection",
        }
      : duration_us > 100_000
        ? { kind: "slow_warn" }
        : { kind: "ok" };

    const newEvent: WireEvent = {
      id: nextEventId,
      edge_id: edge.id,
      protocol: edge.protocol as ProtocolKind,
      timestamp_ms: Date.now(),
      duration_us,
      summary: dropped ? `[CHAOS] ${sample.summary}` : sample.summary,
      status,
      bytes_in: sample.req.length,
      bytes_out: dropped ? 0 : sample.resp.length,
      request_preview: sample.req,
      response_preview: dropped ? "<connection reset / dropped by LocalMesh>" : sample.resp,
    };

    set((s) => {
      const nextEvents = paused ? s.events : [newEvent, ...s.events].slice(0, 250);
      const updatedEdges = s.edges.map((e) => {
        if (e.id !== edge.id) return e;
        const bandwidthMs = e.chaos.bandwidth_kbps
          ? ((sample.req.length + sample.resp.length) / (e.chaos.bandwidth_kbps * 1024)) * 1000
          : 0;
        const addedMs = e.chaos.enabled
          ? e.chaos.latency_ms + e.chaos.jitter_ms * 0.5 + bandwidthMs
          : 0;
        const baseP95 = e.protocol === "redis" ? 4 : e.protocol === "postgres" ? 19 : 32;
        return {
          ...e,
          p50_ms: e.chaos.sever_connection && e.chaos.enabled ? 0 : baseP95 * 0.45 + addedMs,
          p95_ms: e.chaos.sever_connection && e.chaos.enabled ? 0 : baseP95 + addedMs,
          error_rate_pct:
            e.chaos.enabled && e.chaos.sever_connection
              ? 100
              : e.chaos.enabled
                ? e.chaos.drop_rate_pct
                : 0,
        };
      });
      return {
        events: nextEvents,
        edges: updatedEdges,
        nextEventId: s.nextEventId + 1,
      };
    });
  },
}));
