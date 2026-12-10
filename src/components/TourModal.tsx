import React from "react";
import { HelpCircle, Keyboard, ShieldCheck, X } from "lucide-react";

interface Props {
  onClose: () => void;
}

export const TourModal: React.FC<Props> = ({ onClose }) => {
  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="inline-title">
            <HelpCircle size={15} /> HOW TO TEST &amp; USE LOCALMESH (60 SECONDS)
          </h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="tour-list">
          <div className="tour-item">
            <span className="tour-step">01</span>
            <div>
              <strong>Test Immediately Without Docker</strong>
              <p>
                Click the <b>Radio icon</b> (Live Proxy) on the left rail, then click{" "}
                <b>RUN 1-CLICK LOCAL SANDBOX</b>. LocalMesh spins up real local HTTP + Redis
                servers and routes live packets through the Rust Tokio proxy.
              </p>
            </div>
          </div>

          <div className="tour-item">
            <span className="tour-step">02</span>
            <div>
              <strong>Inspect Wire Payloads &amp; Latency Histogram</strong>
              <p>
                Click any glowing bus line (like <code>api-&gt;postgres</code> or{" "}
                <code>local-web-&gt;sandbox-api</code>) to see live decoded queries/requests in the
                right-hand <b>Logic Probe</b> drawer. Click any row to copy SQL or wire bytes.
              </p>
            </div>
          </div>

          <div className="tour-item">
            <span className="tour-step">03</span>
            <div>
              <strong>Inject Chaos &amp; Test App Resilience</strong>
              <p>
                Click <b>+500ms</b> (or drag Latency/Jitter/Drop %) in the Fault Switchboard to watch
                real latencies spike and the bus trace turn amber. Press{" "}
                <kbd><Keyboard size={11} /> K</kbd> anytime to sever/restore the selected link.
              </p>
            </div>
          </div>

          <div className="tour-item">
            <span className="tour-step">04</span>
            <div>
              <strong>Attach Your Own Project</strong>
              <p>
                Click <b>+ ATTACH STACK</b> to paste or load your <code>compose.yaml</code> (auto-generates{" "}
                <code>compose.localmesh.override.yml</code>) or forward any localhost port (e.g.{" "}
                <code>127.0.0.1:15432 -&gt; 127.0.0.1:5432</code>).
              </p>
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <span className="offline-note">
            <ShieldCheck size={13} /> 100% local execution · Zero telemetry leaves your machine.
          </span>
          <button className="btn-primary" onClick={onClose}>
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
