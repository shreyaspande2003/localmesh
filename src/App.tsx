import React, { useEffect, useState } from "react";
import {
  Cpu,
  GitBranch,
  HelpCircle,
  KeyRound,
  Play,
  Plus,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { TopologyCanvas } from "./canvas/TopologyCanvas";
import { EdgeInspector } from "./components/EdgeInspector";
import { LicenseModal } from "./components/LicenseModal";
import { LiveEmptyState } from "./components/LiveEmptyState";
import { RouteModal } from "./components/RouteModal";
import { TourModal } from "./components/TourModal";
import { useMeshStore } from "./stores/useMeshStore";

export const App: React.FC = () => {
  const {
    mode,
    nodes,
    edges,
    events,
    selectedEdgeId,
    paused,
    license,
    runtimes,
    sandboxBusy,
    selectEdge,
    togglePaused,
    setMode,
    updateChaos,
    addRoute,
    startLocalSandbox,
    inspectComposeYaml,
    loadLicense,
    activateLicense,
    deactivateLicense,
    tick,
  } = useMeshStore();

  const [showRouteModal, setShowRouteModal] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [showTourModal, setShowTourModal] = useState(false);

  useEffect(() => {
    void loadLicense();
  }, [loadLicense]);

  useEffect(() => {
    const id = setInterval(() => {
      void tick();
    }, 320);
    return () => clearInterval(id);
  }, [tick]);

  const selectedEdge = edges.find((e) => e.id === selectedEdgeId);
  const totalRps = edges.reduce((acc, e) => acc + e.rps, 0);

  return (
    <div className="app-shell">
      <aside className="telemetry-rail">
        <div className="rail-logo" title="LocalMesh Wire Instrument">
          LM
        </div>
        <button
          className={`rail-btn ${mode === "demo" ? "active" : ""}`}
          onClick={() => setMode("demo")}
          title="Interactive Demo Stack"
        >
          <Cpu size={17} />
        </button>
        <button
          className={`rail-btn ${mode === "live" ? "active" : ""}`}
          onClick={() => setMode("live")}
          title="Live Localhost / Docker Proxy"
        >
          <Radio size={17} />
        </button>
        <button
          className="rail-btn"
          onClick={() => setShowRouteModal(true)}
          title="Attach Compose Stack / Add Port Route"
        >
          <Plus size={17} />
        </button>
        <button
          className="rail-btn"
          onClick={() => setShowLicenseModal(true)}
          title="License & Pro Activation"
        >
          <KeyRound size={17} />
        </button>
        <button
          className="rail-btn"
          onClick={() => setShowTourModal(true)}
          title="How to Test & Use LocalMesh"
        >
          <HelpCircle size={17} />
        </button>
        <div className="rail-spacer" />
        <div className="rail-shield" title="100% Local Zero-Telemetry Proxy">
          <ShieldCheck size={16} />
        </div>
      </aside>

      <div className="main-frame">
        <header className="topbar">
          <div className="brand">
            <strong>LOCALMESH</strong>
            <span className="tag-strip">
              WIRE INSTRUMENT // {mode === "demo" ? "DEMO STACK" : "LIVE PROXY"}
            </span>
          </div>

          <div className="topbar-metrics">
            <span className="metric-cell">
              <GitBranch size={12} /> {nodes.length} NODES · {edges.length} BUSES
            </span>
            <span className="metric-cell cyan">{totalRps.toFixed(1)} REQ/S</span>
            <button
              className={`tier-pill ${license.tier === "pro" ? "pro" : ""}`}
              onClick={() => setShowLicenseModal(true)}
            >
              <KeyRound size={11} />
              <span>{license.tier === "pro" ? "PRO" : "FREE"}</span>
            </button>
            {mode === "demo" ? (
              <button
                className="btn-ghost"
                onClick={() => void startLocalSandbox()}
                disabled={sandboxBusy}
              >
                <Play size={12} /> {sandboxBusy ? "STARTING..." : "TRY LIVE SANDBOX"}
              </button>
            ) : (
              nodes.length === 0 && (
                <button
                  className="btn-ghost"
                  onClick={() => void startLocalSandbox()}
                  disabled={sandboxBusy}
                >
                  <Play size={12} /> {sandboxBusy ? "STARTING..." : "RUN LOCAL SANDBOX"}
                </button>
              )
            )}
            <button className="attach-btn" onClick={() => setShowRouteModal(true)}>
              <Plus size={13} />
              <span>ATTACH STACK</span>
            </button>
          </div>
        </header>

        <main className="workspace">
          <div className="canvas-pane">
            {mode === "demo" && (
              <div className="demo-banner">
                <span>
                  <b>DEMO MODE:</b> Exploring simulated Docker Compose traffic. Click any bus line
                  to inspect SQL/Redis &amp; test <b>+500ms</b> chaos.
                </span>
                <button onClick={() => setMode("live")}>Switch to Live Proxy →</button>
              </div>
            )}

            <div className="canvas-hud">
              <span>DRAG RACK MODULES · CLICK ANY BUS TRACE TO INSPECT &amp; INJECT FAULTS</span>
            </div>

            <TopologyCanvas
              nodes={nodes}
              edges={edges}
              selectedEdgeId={selectedEdgeId}
              onSelectEdge={selectEdge}
            />

            {mode === "live" && nodes.length === 0 && (
              <LiveEmptyState
                runtimes={runtimes}
                sandboxBusy={sandboxBusy}
                onStartSandbox={() => void startLocalSandbox()}
                onOpenAttach={() => setShowRouteModal(true)}
                onSwitchToDemo={() => setMode("demo")}
              />
            )}
          </div>

          <EdgeInspector
            edge={selectedEdge}
            events={events}
            paused={paused}
            onTogglePaused={togglePaused}
            onUpdateChaos={updateChaos}
          />
        </main>
      </div>

      {showRouteModal && (
        <RouteModal
          onClose={() => setShowRouteModal(false)}
          onAddRoute={addRoute}
          onInspectCompose={inspectComposeYaml}
        />
      )}
      {showLicenseModal && (
        <LicenseModal
          license={license}
          onClose={() => setShowLicenseModal(false)}
          onActivate={activateLicense}
          onDeactivate={deactivateLicense}
        />
      )}
      {showTourModal && <TourModal onClose={() => setShowTourModal(false)} />}
    </div>
  );
};
