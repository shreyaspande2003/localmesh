import React, { useState } from "react";
import { ShieldAlert, Zap } from "lucide-react";

type EdgeKey = "api->postgres" | "api->redis";

export const InteractiveMapDemo: React.FC = () => {
  const [selectedEdge, setSelectedEdge] = useState<EdgeKey>("api->postgres");
  const [latencyMs, setLatencyMs] = useState(0);
  const [severed, setSevered] = useState(false);

  const isChaos = severed || latencyMs > 0;
  const edgeStatusColor = severed ? "#EF4444" : latencyMs > 0 ? "#F59E0B" : "#22D3EE";

  const sampleQueries =
    selectedEdge === "api->postgres"
      ? [
          {
            label: "SELECT id, email, plan FROM users WHERE id = $1",
            ms: severed ? "RST" : `${(4.8 + latencyMs).toFixed(1)}ms`,
          },
          {
            label: "SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC",
            ms: severed ? "RST" : `${(14.2 + latencyMs).toFixed(1)}ms`,
          },
        ]
      : [
          {
            label: "GET session:usr_42",
            ms: severed ? "RST" : `${(1.1 + latencyMs).toFixed(1)}ms`,
          },
          {
            label: "SETEX rate:127.0.0.1 60 14",
            ms: severed ? "RST" : `${(0.9 + latencyMs).toFixed(1)}ms`,
          },
        ];

  return (
    <div className="probe-shell">
      <div className="probe-bar">
        <span>OSCILLOSCOPE // LIVE WIRE PROBE</span>
        <span>OVERHEAD &lt;0.5ms · ZERO SDK</span>
      </div>

      <div className="probe-map">
        <div className="rack-node">
          <div className="rack-head">
            <span>01 //</span>
            <span className="proto cyan">HTTP/1.1</span>
          </div>
          <strong>API Service :8080</strong>
          <small>compose network alias</small>
        </div>

        <div className="bus-column">
          <button
            className={`bus-pill ${selectedEdge === "api->postgres" ? "active" : ""}`}
            style={{
              borderColor: selectedEdge === "api->postgres" ? edgeStatusColor : "#252B3B",
            }}
            onClick={() => setSelectedEdge("api->postgres")}
          >
            <span
              className="led"
              style={{ background: selectedEdge === "api->postgres" ? edgeStatusColor : "#22D3EE" }}
            />
            <span>
              api → postgres ·{" "}
              {selectedEdge === "api->postgres" && severed
                ? "RST // SEVERED"
                : selectedEdge === "api->postgres" && latencyMs > 0
                  ? `+${latencyMs}ms`
                  : "19ms p95"}
            </span>
          </button>

          <button
            className={`bus-pill ${selectedEdge === "api->redis" ? "active" : ""}`}
            style={{
              borderColor: selectedEdge === "api->redis" ? edgeStatusColor : "#252B3B",
            }}
            onClick={() => setSelectedEdge("api->redis")}
          >
            <span
              className="led"
              style={{ background: selectedEdge === "api->redis" ? edgeStatusColor : "#22D3EE" }}
            />
            <span>
              api → redis ·{" "}
              {selectedEdge === "api->redis" && severed
                ? "RST // SEVERED"
                : selectedEdge === "api->redis" && latencyMs > 0
                  ? `+${latencyMs}ms`
                  : "4ms p95"}
            </span>
          </button>
        </div>

        <div className="rack-targets">
          <div className={`rack-node ${selectedEdge === "api->postgres" ? "focused" : ""}`}>
            <div className="rack-head">
              <span>02 //</span>
              <span className="proto blue">PGWIRE v3</span>
            </div>
            <strong>Postgres :5432</strong>
          </div>
          <div className={`rack-node ${selectedEdge === "api->redis" ? "focused" : ""}`}>
            <div className="rack-head">
              <span>03 //</span>
              <span className="proto pink">RESP2/3</span>
            </div>
            <strong>Redis :6379</strong>
          </div>
        </div>
      </div>

      <div className="probe-controls">
        <div className="probe-ctrl-top">
          <span className="amber-label">
            <Zap size={13} /> FAULT SWITCHBOARD: <code>{selectedEdge}</code>
          </span>
          <button
            className={`sever-btn ${severed ? "on" : ""}`}
            onClick={() => setSevered((v) => !v)}
          >
            <ShieldAlert size={12} />
            <span>{severed ? "LINK SEVERED (RESTORE)" : "SEVER LINK [K]"}</span>
          </button>
        </div>

        <label className="probe-slider">
          <span>LATENCY</span>
          <input
            type="range"
            min={0}
            max={1500}
            step={100}
            value={latencyMs}
            onChange={(e) => setLatencyMs(Number(e.target.value))}
          />
          <code>+{latencyMs}ms</code>
        </label>

        <div className="probe-stream">
          {sampleQueries.map((q) => (
            <div key={q.label} className={`probe-row ${isChaos ? "chaos" : ""}`}>
              <span>{q.label}</span>
              <code>{q.ms}</code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
