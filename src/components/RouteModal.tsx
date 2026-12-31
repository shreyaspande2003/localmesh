import React, { useEffect, useState } from "react";
import { FileCode2, Radar, RefreshCw, Upload, X } from "lucide-react";
import type { DiscoveredComposeService, DiscoveredLocalPort } from "../stores/useMeshStore";
import type { ProtocolKind, ProxyRouteConfig } from "../types/mesh";

interface Props {
  onClose: () => void;
  onAddRoute: (route: Omit<ProxyRouteConfig, "chaos">) => Promise<void>;
  onDiscoverPorts: () => Promise<DiscoveredLocalPort[]>;
  onInspectCompose: (yaml: string) => Promise<DiscoveredComposeService[]>;
  isPro: boolean;
  onUpgrade: () => void;
}

const SAMPLE_COMPOSE = `services:
  api:
    image: node:22-alpine
    ports:
      - "8080:8080"
  postgres:
    image: postgres:17-alpine
    ports:
      - "5432:5432"
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"`;

export const RouteModal: React.FC<Props> = ({
  onClose,
  onAddRoute,
  onDiscoverPorts,
  onInspectCompose,
  isPro,
  onUpgrade,
}) => {
  const [tab, setTab] = useState<"ports" | "compose" | "manual">("ports");
  const [localPorts, setLocalPorts] = useState<DiscoveredLocalPort[]>([]);
  const [composeYaml, setComposeYaml] = useState(SAMPLE_COMPOSE);
  const [discovered, setDiscovered] = useState<DiscoveredComposeService[]>([]);
  const [sourceLabel, setSourceLabel] = useState("worker");
  const [targetLabel, setTargetLabel] = useState(isPro ? "postgres" : "api");
  const [listenAddr, setListenAddr] = useState("127.0.0.1:18080");
  const [upstreamAddr, setUpstreamAddr] = useState("127.0.0.1:8080");
  const [protocol, setProtocol] = useState<ProtocolKind>("http1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshLocalPorts = async () => {
    setBusy(true);
    setError(null);
    try {
      setLocalPorts(await onDiscoverPorts());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refreshLocalPorts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scanCompose = async (yaml: string) => {
    setBusy(true);
    setError(null);
    try {
      setDiscovered(await onInspectCompose(yaml));
    } catch (cause) {
      setDiscovered([]);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const publishedHostPort = (portSpec: string): { host: string; port: number } | null => {
    if (/\/udp$/i.test(portSpec.trim())) return null;
    const clean = portSpec.trim().replace(/^['"]|['"]$/g, "").replace(/\/tcp$/i, "");
    const ipv6 = clean.match(/^\[([^\]]+)\]:(\d+):(\d+)$/);
    const pieces = clean.split(":");
    let host = "127.0.0.1";
    let portText: string | undefined;
    if (ipv6) {
      host = ipv6[1];
      portText = ipv6[2];
    } else if (pieces.length === 2 && pieces.every((part) => /^\d+$/.test(part))) {
      portText = pieces[0];
    } else if (pieces.length === 3 && /^\d+$/.test(pieces[1]) && /^\d+$/.test(pieces[2])) {
      host = pieces[0] || "127.0.0.1";
      portText = pieces[1];
    }
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    // Docker's 0.0.0.0 binding is reached from the host through loopback.
    if (host === "0.0.0.0" || host === "::") host = "127.0.0.1";
    return { host, port };
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setComposeYaml(text);
      await scanCompose(text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      e.target.value = "";
    }
  };

  const handleScanYaml = async () => {
    await scanCompose(composeYaml);
  };

  const attachUpstream = async (
    targetName: string,
    host: string,
    port: number,
    proto: ProtocolKind
  ) => {
    const listenPort = port <= 55535 ? port + 10000 : port - 10000;
    setBusy(true);
    setError(null);
    try {
      await onAddRoute({
        id: `app->${targetName}`,
        source_label: "app",
        target_label: targetName,
        listen_addr: `127.0.0.1:${listenPort}`,
        upstream_addr: `${host.includes(":") ? `[${host}]` : host}:${port}`,
        protocol: proto,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleAttachService = async (svc: DiscoveredComposeService) => {
    const published = svc.ports.map(publishedHostPort).find(Boolean);
    if (!published) {
      setError(`${svc.name} has no supported published host port. Add a ports mapping such as "5432:5432", then scan again.`);
      return;
    }
    await attachUpstream(svc.name, published.host, published.port, svc.inferred_protocol);
  };

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onAddRoute({
        id: `${sourceLabel}->${targetLabel}`,
        source_label: sourceLabel,
        target_label: targetLabel,
        listen_addr: listenAddr,
        upstream_addr: upstreamAddr,
        protocol,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card wide">
        <div className="modal-header">
          <h3>ATTACH DOCKER COMPOSE OR LOCALHOST PORT</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === "ports" ? "active" : ""}
            onClick={() => setTab("ports")}
          >
            <Radar size={13} /> Active Local Ports
          </button>
          <button
            type="button"
            className={tab === "compose" ? "active" : ""}
            onClick={() => setTab("compose")}
          >
            <FileCode2 size={13} /> Load compose.yaml
          </button>
          <button
            type="button"
            className={tab === "manual" ? "active" : ""}
            onClick={() => setTab("manual")}
          >
            Manual Port Route
          </button>
        </div>

        {tab === "ports" ? (
          <div className="modal-form">
            <div className="compose-bar">
              <span className="modal-hint">
                Auto-detected listening TCP services on this machine. Click Proxy Route to attach in 1 click.
              </span>
              <button type="button" className="btn-ghost" onClick={() => void refreshLocalPorts()} disabled={busy}>
                <RefreshCw size={12} /> {busy ? "SCANNING…" : "Rescan"}
              </button>
            </div>

            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                {!isPro && /pro/i.test(error) && (
                  <button type="button" className="btn-ghost" onClick={onUpgrade}>View Pro</button>
                )}
              </div>
            )}

            <div className="discovered-list">
              <span className="eyebrow">LISTENING PORTS ({localPorts.length})</span>
              {localPorts.length === 0 ? (
                <p className="modal-hint">
                  No local dev servers detected on ports &lt; 49152. Start your app/DB or switch to Load compose.yaml.
                </p>
              ) : (
                localPorts.map((item) => {
                  const locked = !isPro && item.inferred_protocol !== "http1";
                  const listenPort = item.port <= 55535 ? item.port + 10000 : item.port - 10000;
                  return (
                    <div key={item.port} className="discovered-row">
                      <div>
                        <strong>{item.label}</strong>{" "}
                        <code>[{item.inferred_protocol.toUpperCase()}]</code>
                        <small>
                          {" "}
                          :{listenPort} → {item.addr}
                          {item.pid ? ` · pid ${item.pid}` : ""}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="attach-btn"
                        onClick={() =>
                          void attachUpstream(item.label, "127.0.0.1", item.port, item.inferred_protocol)
                        }
                        disabled={busy || locked}
                        title={locked ? "PostgreSQL and Redis routes require Pro" : undefined}
                      >
                        {locked ? "PRO REQUIRED" : "Proxy Route"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : tab === "compose" ? (
          <div className="modal-form">
            <div className="compose-bar">
              <label className="file-pick">
                <Upload size={12} />
                <span>Choose compose.yaml file</span>
                <input type="file" accept=".yml,.yaml" onChange={handleFilePick} hidden />
              </label>
              <button type="button" className="btn-primary" onClick={handleScanYaml} disabled={busy}>
                {busy ? "SCANNING…" : "Scan Services"}
              </button>
            </div>

            <textarea
              className="yaml-input"
              rows={7}
              value={composeYaml}
              onChange={(e) => setComposeYaml(e.target.value)}
            />

            <p className="modal-hint">Compose scan reads short-form published TCP ports. It does not rewrite the Compose network; each route listens on a new localhost port.</p>
            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                {!isPro && /pro/i.test(error) && (
                  <button type="button" className="btn-ghost" onClick={onUpgrade}>View Pro</button>
                )}
              </div>
            )}

            {discovered.length > 0 && (
              <div className="discovered-list">
                <span className="eyebrow">DISCOVERED SERVICES ({discovered.length})</span>
                {discovered.map((svc) => (
                  <div key={svc.name} className="discovered-row">
                    <div>
                      <strong>{svc.name}</strong>{" "}
                      <code>[{svc.inferred_protocol.toUpperCase()}]</code>
                      <small> ports: {svc.ports.join(", ") || "none published"}</small>
                    </div>
                    <button
                      type="button"
                      className="attach-btn"
                      onClick={() => void handleAttachService(svc)}
                      disabled={busy || (!isPro && svc.inferred_protocol !== "http1")}
                      title={!isPro && svc.inferred_protocol !== "http1" ? "PostgreSQL and Redis routes require Pro" : undefined}
                    >
                      {!isPro && svc.inferred_protocol !== "http1" ? "PRO REQUIRED" : "Proxy Route"}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submitManual} className="modal-form">
            <div className="grid-2">
              <label>
                Source Node
                <input value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} required />
              </label>
              <label>
                Target Node
                <input value={targetLabel} onChange={(e) => setTargetLabel(e.target.value)} required />
              </label>
            </div>
            <div className="grid-2">
              <label>
                Proxy Listen Address
                <input value={listenAddr} onChange={(e) => setListenAddr(e.target.value)} required />
              </label>
              <label>
                Upstream Target
                <input value={upstreamAddr} onChange={(e) => setUpstreamAddr(e.target.value)} required />
              </label>
            </div>
            <label>
              Wire Protocol
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProtocolKind)}
              >
                <option value="http1">HTTP/1.1</option>
                <option value="web_socket" disabled={!isPro}>WebSocket {!isPro ? "— Pro" : ""}</option>
                <option value="postgres" disabled={!isPro}>PostgreSQL (pgwire v3){!isPro ? " — Pro" : ""}</option>
                <option value="redis" disabled={!isPro}>Redis (RESP2/RESP3){!isPro ? " — Pro" : ""}</option>
                <option value="raw_tcp" disabled={!isPro}>Raw TCP{!isPro ? " — Pro" : ""}</option>
              </select>
            </label>

            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                {!isPro && /pro/i.test(error) && (
                  <button type="button" className="btn-ghost" onClick={onUpgrade}>View Pro</button>
                )}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "STARTING…" : "Start Proxy Route"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
