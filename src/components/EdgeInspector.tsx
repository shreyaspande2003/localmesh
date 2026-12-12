import React, { useEffect, useMemo, useState } from "react";
import { Copy, Pause, Play, Search, ShieldAlert, Trash2, Zap } from "lucide-react";
import type { ChaosConfig, EdgeSnapshot, WireEvent } from "../types/mesh";

interface Props {
  edge: EdgeSnapshot | undefined;
  events: WireEvent[];
  paused: boolean;
  live: boolean;
  chaosLocked: boolean;
  onTogglePaused: () => void;
  onUpdateChaos: (edgeId: string, chaos: ChaosConfig) => void;
  onRemoveRoute: (edgeId: string) => void;
  onUpgrade: () => void;
}

type FilterMode = "all" | "slow" | "errors";

const LATENCY_PRESETS = [0, 250, 500, 1500];

export const EdgeInspector: React.FC<Props> = ({
  edge,
  events,
  paused,
  live,
  chaosLocked,
  onTogglePaused,
  onUpdateChaos,
  onRemoveRoute,
  onUpgrade,
}) => {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<WireEvent | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  useEffect(() => {
    setSelectedEvent(null);
  }, [edge?.id]);

  const allEdgeEvents = useMemo(() => {
    if (!edge) return [];
    return events.filter((ev) => ev.edge_id === edge.id);
  }, [edge, events]);

  const edgeEvents = useMemo(() => {
    return allEdgeEvents.filter((ev) => {
      if (filter === "slow" && ev.duration_us < 100_000) return false;
      if (filter === "errors" && ev.status.kind !== "error") return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          ev.summary.toLowerCase().includes(q) ||
          ev.request_preview.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allEdgeEvents, filter, search]);

  useEffect(() => {
    if (!edge || chaosLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable) ||
        e.repeat || e.metaKey || e.ctrlKey || e.altKey
      ) {
        return;
      }
      if (e.key.toLowerCase() === "k") {
        onUpdateChaos(edge.id, {
          ...edge.chaos,
          enabled:
            !edge.chaos.sever_connection ||
            edge.chaos.latency_ms > 0 ||
            edge.chaos.jitter_ms > 0 ||
            edge.chaos.drop_rate_pct > 0 ||
            (edge.chaos.bandwidth_kbps ?? 0) > 0,
          sever_connection: !edge.chaos.sever_connection,
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [edge, chaosLocked, onUpdateChaos]);

  if (!edge) {
    return (
      <aside className="inspector empty-state">
        <span className="eyebrow">LOGIC PROBE // STANDBY</span>
        <p>Select any circuit bus trace to inspect decoded wire frames and inject chaos.</p>
      </aside>
    );
  }

  const patchChaos = (patch: Partial<ChaosConfig>) => {
    const next: ChaosConfig = { ...edge.chaos, ...patch };
    const anyActive =
      next.sever_connection || next.latency_ms > 0 || next.jitter_ms > 0 ||
      next.drop_rate_pct > 0 || (next.bandwidth_kbps ?? 0) > 0;
    if (patch.enabled === undefined) {
      next.enabled = anyActive;
    }
    onUpdateChaos(edge.id, next);
  };

  const copyPayload = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      setTimeout(() => setCopiedLabel(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  // Last 24 events for live mini oscilloscope histogram
  const sparkBars = allEdgeEvents.slice(0, 24).reverse();

  const formatCopyText = (ev: WireEvent, asCurl: boolean) => {
    if (asCurl && (ev.protocol === "http1" || ev.protocol === "web_socket")) {
      const firstLine = ev.request_preview.split(/\r?\n/)[0] ?? "GET / HTTP/1.1";
      const [method = "GET", path = "/"] = firstLine.split(" ");
      return `curl -i -X ${method} "http://localhost:8080${path}"`;
    }
    return ev.request_preview;
  };

  return (
    <aside className="inspector">
      <header className="inspector-header">
        <div>
          <span className="eyebrow">LOGIC PROBE // ACTIVE TRACE</span>
          <h2>{edge.id}</h2>
        </div>
        <button className="probe-btn" onClick={onTogglePaused}>
          {paused ? <Play size={13} /> : <Pause size={13} />}
          <span>{paused ? "RESUME" : "CAPTURE"}</span>
        </button>
        {live && (
          <button className="probe-btn stop-route-btn" onClick={() => onRemoveRoute(edge.id)} title="Stop this local proxy route">
            <Trash2 size={12} /> <span>STOP ROUTE</span>
          </button>
        )}
      </header>

      {/* Live mini latency histogram */}
      <div className="oscilloscope-strip" title="Last 24 frames latency profile">
        <div className="osc-meta">
          <span>FRAME LATENCY PROFILE</span>
          <span>
            p50 {edge.p50_ms.toFixed(1)}ms · p95 {edge.p95_ms.toFixed(1)}ms
          </span>
        </div>
        <div className="osc-bars">
          {Array.from({ length: 24 }).map((_, i) => {
            const ev = sparkBars[i];
            if (!ev) return <span key={`idle-${i}`} className="osc-bar idle" />;
            const ms = ev.duration_us / 1000;
            const heightPct = Math.min(100, Math.max(12, Math.log10(ms + 1) * 34));
            const cls =
              ev.status.kind === "error"
                ? "err"
                : ms > 100
                  ? "warn"
                  : "ok";
            const formatCopyText = (ev: WireEvent, asCurl: boolean) => {
    if (asCurl && (ev.protocol === "http1" || ev.protocol === "web_socket")) {
      const firstLine = ev.request_preview.split(/\r?\n/)[0] ?? "GET / HTTP/1.1";
      const [method = "GET", path = "/"] = firstLine.split(" ");
      return `curl -i -X ${method} "http://localhost:8080${path}"`;
    }
    return ev.request_preview;
  };

  return (
              <span
                key={`bar-${ev.id}`}
                className={`osc-bar ${cls}`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>
      </div>

      {/* Hardware-inspired Fault Injection Switchboard */}
      <section className="chaos-rack">
        <div className="chaos-top">
          <div className="chaos-title">
            <Zap size={13} />
            <span>FAULT SWITCHBOARD</span>
          </div>
          <button
            className={`sever-btn ${edge.chaos.enabled && edge.chaos.sever_connection ? "active" : ""}`}
            onClick={() => patchChaos({ sever_connection: !edge.chaos.sever_connection })}
            disabled={chaosLocked}
          >
            <ShieldAlert size={13} />
            <span>
              {edge.chaos.sever_connection && edge.chaos.enabled ? "LINK SEVERED [K]" : "SEVER LINK [K]"}
            </span>
          </button>
        </div>

        {chaosLocked && (
          <div className="upgrade-hint">
            Free includes one active fault rule. Disable it on the other route or{" "}
            <button type="button" onClick={onUpgrade}>view Pro</button>.
          </div>
        )}

        <div className="preset-strip">
          {LATENCY_PRESETS.map((preset) => (
            <button
              key={preset}
              className={edge.chaos.latency_ms === preset ? "active" : ""}
              onClick={() => patchChaos({ latency_ms: preset })}
              disabled={chaosLocked}
            >
              {preset === 0 ? "0ms" : `+${preset}ms`}
            </button>
          ))}
        </div>

        <label className="slider-row">
          <span>LATENCY</span>
          <input
            type="range"
            min={0}
            max={2500}
            step={50}
            value={edge.chaos.latency_ms}
            onChange={(e) => patchChaos({ latency_ms: Number(e.target.value) })}
            disabled={chaosLocked}
          />
          <span className="mono-val">+{edge.chaos.latency_ms}ms</span>
        </label>

        <label className="slider-row">
          <span>JITTER</span>
          <input
            type="range"
            min={0}
            max={1000}
            step={25}
            value={edge.chaos.jitter_ms}
            onChange={(e) => patchChaos({ jitter_ms: Number(e.target.value) })}
            disabled={chaosLocked}
          />
          <span className="mono-val">±{edge.chaos.jitter_ms}ms</span>
        </label>

        <label className="slider-row">
          <span>DROP / RST</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={edge.chaos.drop_rate_pct}
            onChange={(e) => patchChaos({ drop_rate_pct: Number(e.target.value) })}
            disabled={chaosLocked}
          />
          <span className="mono-val">{edge.chaos.drop_rate_pct}%</span>
        </label>

        <label className="slider-row">
          <span>BANDWIDTH</span>
          <input
            type="range"
            min={0}
            max={10000}
            step={250}
            value={edge.chaos.bandwidth_kbps ?? 0}
            onChange={(e) => {
              const value = Number(e.target.value);
              patchChaos({ bandwidth_kbps: value === 0 ? null : value });
            }}
            disabled={chaosLocked}
          />
          <span className="mono-val">{edge.chaos.bandwidth_kbps ? `${edge.chaos.bandwidth_kbps} KB/s` : "NO CAP"}</span>
        </label>
      </section>

      <div className="stream-toolbar">
        <div className="filter-pills">
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
            ALL ({allEdgeEvents.length})
          </button>
          <button className={filter === "slow" ? "active" : ""} onClick={() => setFilter("slow")}>
            SLOW &gt;100ms
          </button>
          <button className={filter === "errors" ? "active" : ""} onClick={() => setFilter("errors")}>
            ERRORS
          </button>
        </div>
        <div className="search-box">
          <Search size={13} />
          <input
            type="text"
            placeholder="Filter SQL, RESP key, HTTP path..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="event-list">
        {edgeEvents.slice(0, 60).map((ev) => {
          const ms = (ev.duration_us / 1000).toFixed(1);
          const isSelected = selectedEvent?.id === ev.id;
          return (
            <button
              key={ev.id}
              className={`event-row ${ev.status.kind} ${isSelected ? "selected" : ""}`}
              onClick={() => setSelectedEvent(ev)}
            >
              <span className="event-summary">{ev.summary}</span>
              <span className="event-ms">{ms}ms</span>
            </button>
          );
        })}
        {edgeEvents.length === 0 && (
          <div className="no-events">Listening for frames on {edge.id}...</div>
        )}
      </div>

      {selectedEvent && (
        <div className="payload-panel">
          <div className="payload-actions">
            <span className="mono-val">
              RX {selectedEvent.bytes_in}B · TX {selectedEvent.bytes_out}B
            </span>
            <div style={{ display: "inline-flex", gap: 6 }}>
              {(edge.protocol === "http1" || edge.protocol === "web_socket") && (
                <button
                  className="copy-btn"
                  onClick={() => copyPayload(formatCopyText(selectedEvent, true), "CURL COPIED")}
                >
                  <Copy size={12} />
                  <span>{copiedLabel === "CURL COPIED" ? "CURL COPIED" : "COPY cURL"}</span>
                </button>
              )}
              <button
                className="copy-btn"
                onClick={() => copyPayload(formatCopyText(selectedEvent, false), "COPIED")}
              >
                <Copy size={12} />
                <span>
                  {copiedLabel === "COPIED"
                    ? "COPIED"
                    : edge.protocol === "postgres"
                      ? "COPY SQL"
                      : "COPY WIRE"}
                </span>
              </button>
            </div>
          </div>
          <pre>{selectedEvent.request_preview}</pre>
          <pre className="resp">{selectedEvent.response_preview}</pre>
        </div>
      )}
    </aside>
  );
};
