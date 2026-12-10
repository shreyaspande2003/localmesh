import React from "react";
import { Cpu, FileCode2, Play, Plus, Radio } from "lucide-react";
import type { RuntimeEndpoint } from "../stores/useMeshStore";

interface Props {
  runtimes: RuntimeEndpoint[];
  sandboxBusy: boolean;
  onStartSandbox: () => void;
  onOpenAttach: () => void;
  onSwitchToDemo: () => void;
}

export const LiveEmptyState: React.FC<Props> = ({
  runtimes,
  sandboxBusy,
  onStartSandbox,
  onOpenAttach,
  onSwitchToDemo,
}) => {
  return (
    <div className="empty-overlay">
      <div className="empty-card">
        <div className="empty-head">
          <Radio size={18} className="cyan-icon" />
          <div>
            <span className="eyebrow">LIVE PROXY // READY TO ATTACH</span>
            <h2>Connect a local stack to start capturing wire traffic</h2>
          </div>
        </div>

        <p className="empty-desc">
          LocalMesh forwards TCP traffic only when a client is configured to use a LocalMesh route.
          It can inspect HTTP/1.1, PostgreSQL (pgwire), and Redis (RESP) traffic without SDKs.
        </p>

        <div className="steps-3">
          <div className="step-box">
            <span>01 // ATTACH</span>
            <strong>Choose a service or local port</strong>
            <small>Point the client to the route's localhost listen address.</small>
          </div>
          <div className="step-box">
            <span>02 // INSPECT</span>
            <strong>Click any bus line on the map</strong>
            <small>Read supported payload previews for traffic using that route.</small>
          </div>
          <div className="step-box">
            <span>03 // CHAOS</span>
            <strong>Inject +500ms lag or press K</strong>
            <small>Verify timeouts &amp; fallbacks before deploying to prod.</small>
          </div>
        </div>

        {runtimes.length > 0 && (
          <div className="runtime-strip">
            <span className="eyebrow">DETECTED RUNTIMES:</span>
            {runtimes.map((rt) => (
              <span key={rt.runtime} className={`rt-badge ${rt.detected ? "up" : ""}`}>
                {rt.runtime}: {rt.detected ? "SOCKET FOUND" : "NOT DETECTED"}
              </span>
            ))}
          </div>
        )}

        <div className="empty-actions">
          <button className="attach-btn" onClick={onStartSandbox} disabled={sandboxBusy}>
            <Play size={13} />
            <span>{sandboxBusy ? "STARTING SANDBOX..." : "RUN 1-CLICK LOCAL SANDBOX (NO DOCKER)"}</span>
          </button>
          <button className="btn-ghost" onClick={onOpenAttach}>
            <FileCode2 size={13} />
            <span>LOAD COMPOSE.YAML / ADD PORT</span>
          </button>
          <button className="btn-ghost" onClick={onSwitchToDemo}>
            <Cpu size={13} />
            <span>VIEW DEMO STACK</span>
          </button>
        </div>
      </div>
    </div>
  );
};
