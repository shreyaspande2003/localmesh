import React, { useEffect, useRef } from "react";
import type { EdgeSnapshot, NodeSnapshot } from "../types/mesh";

interface Props {
  nodes: NodeSnapshot[];
  edges: EdgeSnapshot[];
  selectedEdgeId: string | null;
  onSelectEdge: (edgeId: string | null) => void;
}

interface NodePos {
  x: number;
  y: number;
}

const NODE_W = 172;
const NODE_H = 78;

const DEFAULT_LAYOUT: Record<string, NodePos> = {
  frontend: { x: 26, y: 268 },
  api: { x: 304, y: 268 },
  auth: { x: 596, y: 112 },
  postgres: { x: 596, y: 268 },
  redis: { x: 596, y: 424 },
};

function traceColor(edge: EdgeSnapshot): string {
  if (edge.chaos.enabled && edge.chaos.sever_connection) return "#EF4444";
  if (edge.error_rate_pct > 0 || edge.p95_ms >= 250) return "#EF4444";
  if (edge.p95_ms >= 50 || (edge.chaos.enabled && edge.chaos.latency_ms > 0)) return "#F59E0B";
  return "#22D3EE";
}

function protocolTag(protocol: string): { code: string; accent: string } {
  switch (protocol) {
    case "postgres":
      return { code: "PGWIRE v3", accent: "#60A5FA" };
    case "redis":
      return { code: "RESP2/3", accent: "#F472B6" };
    default:
      return { code: "HTTP/1.1", accent: "#22D3EE" };
  }
}

function cubicPoint(
  t: number,
  p0: NodePos,
  p1: NodePos,
  p2: NodePos,
  p3: NodePos
): NodePos {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function traceControlPoints(src: NodePos, dst: NodePos) {
  const p0 = { x: src.x + NODE_W, y: src.y + NODE_H / 2 };
  const p3 = { x: dst.x, y: dst.y + NODE_H / 2 };
  const dx = Math.max(58, Math.abs(p3.x - p0.x) * 0.52);
  return {
    p0,
    p1: { x: p0.x + dx, y: p0.y },
    p2: { x: p3.x - dx, y: p3.y },
    p3,
  };
}

export const TopologyCanvas: React.FC<Props> = ({
  nodes,
  edges,
  selectedEdgeId,
  onSelectEdge,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const positionsRef = useRef<Record<string, NodePos>>({ ...DEFAULT_LAYOUT });
  const dragRef = useRef<{ nodeId: string; offsetX: number; offsetY: number } | null>(null);
  const stateRef = useRef({ nodes, edges, selectedEdgeId });

  stateRef.current = { nodes, edges, selectedEdgeId };

  useEffect(() => {
    const pos = positionsRef.current;
    nodes.forEach((n, idx) => {
      if (!pos[n.id]) {
        pos[n.id] = {
          x: 120 + (idx % 3) * 260,
          y: 110 + Math.floor(idx / 3) * 140,
        };
      }
    });
  }, [nodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startMs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const draw = (now: number) => {
      const { nodes: curNodes, edges: curEdges, selectedEdgeId: curSel } = stateRef.current;
      const elapsedSec = (now - startMs) / 1000;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;

      // Blueprint carbon-slate surface with 40px architectural gridlines & crosshairs
      ctx.fillStyle = "#0C0D10";
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "#151821";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 40; gx < w; gx += 40) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = 40; gy < h; gy += 40) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();

      // Subtle registration crosshairs at 160px intervals
      ctx.strokeStyle = "#262C3B";
      ctx.beginPath();
      for (let gx = 160; gx < w; gx += 160) {
        for (let gy = 160; gy < h; gy += 160) {
          ctx.moveTo(gx - 4, gy);
          ctx.lineTo(gx + 4, gy);
          ctx.moveTo(gx, gy - 4);
          ctx.lineTo(gx, gy + 4);
        }
      }
      ctx.stroke();

      // Circuit bus traces + directional signal pulses
      for (const edge of curEdges) {
        const src = positionsRef.current[edge.source_id];
        const dst = positionsRef.current[edge.target_id];
        if (!src || !dst) continue;

        const { p0, p1, p2, p3 } = traceControlPoints(src, dst);
        const color = traceColor(edge);
        const isSelected = edge.id === curSel;
        const chaosActive = edge.chaos.enabled;
        const severed = chaosActive && edge.chaos.sever_connection;

        // Outer bus glow when selected
        if (isSelected) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
          ctx.strokeStyle = "rgba(34, 211, 238, 0.20)";
          ctx.lineWidth = 9;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 2.6 : 1.7;
        if (chaosActive) {
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -elapsedSec * 30;
        }
        ctx.stroke();
        ctx.restore();

        // Port connector pins
        for (const pin of [p0, p3]) {
          ctx.fillStyle = "#0C0D10";
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.fillRect(pin.x - 3, pin.y - 3, 6, 6);
          ctx.strokeRect(pin.x - 3, pin.y - 3, 6, 6);
        }

        // Moving signal pulses (rectangular oscilloscope ticks instead of soft circles)
        if (!severed && edge.rps > 0) {
          const count = Math.min(5, Math.max(1, Math.round(edge.rps / 10)));
          const speed = Math.max(0.24, Math.min(1.25, 0.72 - edge.p95_ms / 1100));
          for (let i = 0; i < count; i++) {
            const t = (elapsedSec * speed + i / count) % 1;
            const pt = cubicPoint(t, p0, p1, p2, p3);
            ctx.fillStyle = "#F8FAFC";
            ctx.shadowColor = color;
            ctx.shadowBlur = 8;
            ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
            ctx.shadowBlur = 0;
          }
        }

        // Sharp technical tag on midpoint
        const mid = cubicPoint(0.5, p0, p1, p2, p3);
        const label = severed
          ? "RST // SEVERED"
          : chaosActive && edge.chaos.latency_ms > 0
            ? `+${edge.chaos.latency_ms}ms CHAOS`
            : chaosActive && edge.chaos.drop_rate_pct > 0
              ? `${Math.round(edge.chaos.drop_rate_pct)}% DROP`
              : `${edge.p95_ms.toFixed(0)}ms · ${edge.rps.toFixed(1)}/s`;

        ctx.font = '500 10.5px "IBM Plex Mono", monospace';
        const tagW = ctx.measureText(label).width + 14;
        const tagH = 20;
        ctx.fillStyle = isSelected ? "#171C26" : "#101218";
        ctx.strokeStyle = chaosActive ? color : isSelected ? "#22D3EE" : "#272D3B";
        ctx.lineWidth = 1;
        ctx.fillRect(mid.x - tagW / 2, mid.y - tagH / 2, tagW, tagH);
        ctx.strokeRect(mid.x - tagW / 2, mid.y - tagH / 2, tagW, tagH);

        ctx.fillStyle = chaosActive ? color : isSelected ? "#22D3EE" : "#CBD5E1";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, mid.x, mid.y + 0.5);
      }

      // Rack-style hardware module nodes
      curNodes.forEach((node, idx) => {
        const pos = positionsRef.current[node.id];
        if (!pos) return;
        const tag = protocolTag(node.protocol);

        ctx.save();
        // Card body
        ctx.fillStyle = "#12141B";
        ctx.strokeStyle = "#252B39";
        ctx.lineWidth = 1;
        ctx.fillRect(pos.x, pos.y, NODE_W, NODE_H);
        ctx.strokeRect(pos.x, pos.y, NODE_W, NODE_H);

        // Top rack header strip
        ctx.fillStyle = "#181B24";
        ctx.fillRect(pos.x, pos.y, NODE_W, 22);
        ctx.fillStyle = tag.accent;
        ctx.fillRect(pos.x, pos.y, 3, 22);

        // Slot index + protocol code
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#7D8596";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`0${idx + 1} //`, pos.x + 10, pos.y + 11.5);

        ctx.fillStyle = tag.accent;
        ctx.textAlign = "right";
        ctx.fillText(tag.code, pos.x + NODE_W - 10, pos.y + 11.5);

        // Service name & socket address
        ctx.textAlign = "left";
        ctx.fillStyle = "#F1F5F9";
        ctx.font = '600 13.5px "Space Grotesk", sans-serif';
        ctx.fillText(node.label, pos.x + 11, pos.y + 42);

        ctx.fillStyle = "#7D8596";
        ctx.font = '400 10.5px "IBM Plex Mono", monospace';
        ctx.fillText(node.addr, pos.x + 11, pos.y + 62);

        // Animated mini activity LED on right bottom
        const pulse = 0.4 + 0.6 * Math.abs(Math.sin(elapsedSec * 3 + idx));
        ctx.fillStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
        ctx.fillRect(pos.x + NODE_W - 14, pos.y + NODE_H - 12, 5, 5);
        ctx.restore();
      });

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const toLocalCoords = (e: React.MouseEvent<HTMLCanvasElement>): NodePos => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toLocalCoords(e);
    for (const node of [...nodes].reverse()) {
      const pos = positionsRef.current[node.id];
      if (!pos) continue;
      if (pt.x >= pos.x && pt.x <= pos.x + NODE_W && pt.y >= pos.y && pt.y <= pos.y + NODE_H) {
        dragRef.current = { nodeId: node.id, offsetX: pt.x - pos.x, offsetY: pt.y - pos.y };
        return;
      }
    }

    let bestEdge: string | null = null;
    let bestDist = 20;
    for (const edge of edges) {
      const src = positionsRef.current[edge.source_id];
      const dst = positionsRef.current[edge.target_id];
      if (!src || !dst) continue;
      const { p0, p1, p2, p3 } = traceControlPoints(src, dst);
      for (let i = 0; i <= 24; i++) {
        const c = cubicPoint(i / 24, p0, p1, p2, p3);
        const d = Math.hypot(pt.x - c.x, pt.y - c.y);
        if (d < bestDist) {
          bestDist = d;
          bestEdge = edge.id;
        }
      }
    }
    if (bestEdge) onSelectEdge(bestEdge);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const pt = toLocalCoords(e);
    positionsRef.current[dragRef.current.nodeId] = {
      x: Math.max(16, pt.x - dragRef.current.offsetX),
      y: Math.max(16, pt.y - dragRef.current.offsetY),
    };
  };

  const handleMouseUp = () => {
    dragRef.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className="mesh-canvas"
    />
  );
};
