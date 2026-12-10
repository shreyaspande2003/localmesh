import React, { useState } from "react";
import { FileCode2, Upload, X } from "lucide-react";
import type { DiscoveredComposeService } from "../stores/useMeshStore";
import type { ProtocolKind, ProxyRouteConfig } from "../types/mesh";

interface Props {
  onClose: () => void;
  onAddRoute: (route: Omit<ProxyRouteConfig, "chaos">) => Promise<void>;
  onInspectCompose: (yaml: string) => Promise<DiscoveredComposeService[]>;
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

export const RouteModal: React.FC<Props> = ({ onClose, onAddRoute, onInspectCompose }) => {
  const [tab, setTab] = useState<"compose" | "manual">("compose");
  const [composeYaml, setComposeYaml] = useState(SAMPLE_COMPOSE);
  const [discovered, setDiscovered] = useState<DiscoveredComposeService[]>([]);
  const [sourceLabel, setSourceLabel] = useState("worker");
  const [targetLabel, setTargetLabel] = useState("postgres");
  const [listenAddr, setListenAddr] = useState("127.0.0.1:15432");
  const [upstreamAddr, setUpstreamAddr] = useState("127.0.0.1:5432");
  const [protocol, setProtocol] = useState<ProtocolKind>("postgres");

  const composePreview = `services:
  localmesh-proxy:
    image: ghcr.io/localmesh/sidecar:latest
    networks:
      default:
        aliases:
          - ${targetLabel}-mesh
    ports:
      - "${listenAddr.split(":")[1] ?? "15432"}:${upstreamAddr.split(":")[1] ?? "5432"}"`;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setComposeYaml(text);
    const svcs = await onInspectCompose(text);
    setDiscovered(svcs);
  };

  const handleScanYaml = async () => {
    const svcs = await onInspectCompose(composeYaml);
    setDiscovered(svcs);
  };

  const handleAttachService = async (svc: DiscoveredComposeService) => {
    const rawPort = svc.ports[0]?.split(":").pop() ?? "8080";
    const upPort = Number(rawPort) || 8080;
    const listenPort = upPort + 10000;
    await onAddRoute({
      id: `app->${svc.name}`,
      source_label: "app",
      target_label: svc.name,
      listen_addr: `127.0.0.1:${listenPort}`,
      upstream_addr: `127.0.0.1:${upPort}`,
      protocol: svc.inferred_protocol,
    });
    onClose();
  };

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAddRoute({
      id: `${sourceLabel}->${targetLabel}`,
      source_label: sourceLabel,
      target_label: targetLabel,
      listen_addr: listenAddr,
      upstream_addr: upstreamAddr,
      protocol,
    });
    onClose();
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

        {tab === "compose" ? (
          <div className="modal-form">
            <div className="compose-bar">
              <label className="file-pick">
                <Upload size={12} />
                <span>Choose compose.yaml file</span>
                <input type="file" accept=".yml,.yaml" onChange={handleFilePick} hidden />
              </label>
              <button type="button" className="btn-primary" onClick={handleScanYaml}>
                Scan Services
              </button>
            </div>

            <textarea
              className="yaml-input"
              rows={7}
              value={composeYaml}
              onChange={(e) => setComposeYaml(e.target.value)}
            />

            {discovered.length > 0 && (
              <div className="discovered-list">
                <span className="eyebrow">DISCOVERED SERVICES ({discovered.length})</span>
                {discovered.map((svc) => (
                  <div key={svc.name} className="discovered-row">
                    <div>
                      <strong>{svc.name}</strong>{" "}
                      <code>[{svc.inferred_protocol.toUpperCase()}]</code>
                      <small> ports: {svc.ports.join(", ") || "none"}</small>
                    </div>
                    <button
                      type="button"
                      className="attach-btn"
                      onClick={() => void handleAttachService(svc)}
                    >
                      Proxy Route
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
                <option value="postgres">PostgreSQL (pgwire v3)</option>
                <option value="redis">Redis (RESP2/RESP3)</option>
                <option value="raw_tcp">Raw TCP</option>
              </select>
            </label>

            <div className="override-preview">
              <span>Generated compose.localmesh.override.yml</span>
              <pre>{composePreview}</pre>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Start Proxy Route
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
