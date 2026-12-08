import React, { useState } from "react";
import { X } from "lucide-react";
import type { ProtocolKind, ProxyRouteConfig } from "../types/mesh";

interface Props {
  onClose: () => void;
  onAddRoute: (route: Omit<ProxyRouteConfig, "chaos">) => Promise<void>;
}

export const RouteModal: React.FC<Props> = ({ onClose, onAddRoute }) => {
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

  const submit = async (e: React.FormEvent) => {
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
      <div className="modal-card">
        <div className="modal-header">
          <h3>Add Localhost Proxy Route / Compose Override</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={submit} className="modal-form">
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
      </div>
    </div>
  );
};
