import React, { useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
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

const NODE_W = 176;
const NODE_H = 82;
const NODE_R = 8;

const DEFAULT_LAYOUT: Record<string, NodePos> = {
  frontend: { x: 28, y: 268 },
  api: { x: 306, y: 268 },
  auth: { x: 598, y: 112 },
  postgres: { x: 598, y: 268 },
  redis: { x: 598, y: 424 },
};

function traceColor(edge: EdgeSnapshot): string {
  if (edge.chaos.enabled && edge.chaos.sever_connection) return "#EF4444";
  if (edge.error_rate_pct > 0 || edge.p95_ms >= 250) return "#EF4444";
  if (edge.p95_ms >= 50 || (edge.chaos.enabled && edge.chaos.latency_ms > 0)) return "#F59E0B";
  return "#22D3EE";
}

function protocolTag(protocol: string): { code: string; accent: string; kind: "pg" | "redis" | "http" } {
  switch (protocol) {
    case "postgres":
      return { code: "PGWIRE v3", accent: "#60A5FA", kind: "pg" };
    case "redis":
      return { code: "RESP2/3", accent: "#F472B6", kind: "redis" };
    default:
      return { code: "HTTP/1.1", accent: "#22D3EE", kind: "http" };
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawProtocolGlyph(
  ctx: CanvasRenderingContext2D,
  kind: "pg" | "redis" | "http",
  x: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.25;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (kind === "pg") {
    // Stacked database cylinder
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 3, 5, 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 3);
    ctx.lineTo(x + 1, y + 9);
    ctx.ellipse(x + 6, y + 9, 5, 2, 0, Math.PI, 0, true);
    ctx.lineTo(x + 11, y + 3);
    ctx.stroke();
  } else if (kind === "redis") {
    // Layered diamond cache icon
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 1);
    ctx.lineTo(x + 11, y + 4.5);
    ctx.lineTo(x + 6, y + 8);
    ctx.lineTo(x + 1, y + 4.5);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 1.5, y + 8);
    ctx.lineTo(x + 6, y + 11);
    ctx.lineTo(x + 10.5, y + 8);
    ctx.stroke();
  } else {
    // Crisp HTTP bidirectional pulse / node icon
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 6);
    ctx.lineTo(x + 3.5, y + 6);
    ctx.lineTo(x + 5, y + 2);
    ctx.lineTo(x + 7.5, y + 10);
    ctx.lineTo(x + 9, y + 6);
    ctx.lineTo(x + 11, y + 6);
    ctx.stroke();
  }
  ctx.restore();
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

function cubicTangent(
  t: number,
  p0: NodePos,
  p1: NodePos,
  p2: NodePos,
  p3: NodePos
): NodePos {
  const u = 1 - t;
  return {
    x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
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
  const hoverRef = useRef<{ nodeId: string | null; edgeId: string | null }>({
    nodeId: null,
    edgeId: null,
  });
  const [zoom, setZoom] = useState(1);
  const [cursor, setCursor] = useState<"grab" | "grabbing" | "pointer">("grab");
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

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

  const resetLayout = () => {
    positionsRef.current = { ...DEFAULT_LAYOUT };
    nodes.forEach((n, idx) => {
      if (!positionsRef.current[n.id]) {
        positionsRef.current[n.id] = {
          x: 120 + (idx % 3) * 260,
          y: 110 + Math.floor(idx / 3) * 140,
        };
      }
    });
    setZoom(1);
  };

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
      const z = zoomRef.current;

      // Blueprint carbon-slate surface with subtle vignette
      ctx.fillStyle = "#0C0D10";
      ctx.fillRect(0, 0, w, h);

      const bgGlow = ctx.createRadialGradient(w * 0.42, h * 0.46, 20, w * 0.42, h * 0.46, Math.max(w, h) * 0.6);
      bgGlow.addColorStop(0, "rgba(34, 211, 238, 0.045)");
      bgGlow.addColorStop(1, "rgba(12, 13, 16, 0)");
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      // 40px architectural gridlines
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

      // Registration crosshairs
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

      // Apply zoom transform around top-left padded origin
      ctx.save();
      ctx.scale(z, z);

      const activeEdge = curEdges.find((e) => e.id === curSel);
      const activeNodeIds = new Set<string>();
      if (activeEdge) {
        activeNodeIds.add(activeEdge.source_id);
        activeNodeIds.add(activeEdge.target_id);
      }

      // Circuit bus traces + directional arrowheads + signal pulses
      for (const edge of curEdges) {
        const src = positionsRef.current[edge.source_id];
        const dst = positionsRef.current[edge.target_id];
        if (!src || !dst) continue;

        const { p0, p1, p2, p3 } = traceControlPoints(src, dst);
        const color = traceColor(edge);
        const isSelected = edge.id === curSel;
        const isHovered = edge.id === hoverRef.current.edgeId;
        const chaosActive = edge.chaos.enabled;
        const severed = chaosActive && edge.chaos.sever_connection;

        if (isSelected || isHovered) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
          ctx.strokeStyle =
            color === "#EF4444"
              ? "rgba(239, 68, 68, 0.20)"
              : color === "#F59E0B"
                ? "rgba(245, 158, 11, 0.20)"
                : "rgba(34, 211, 238, 0.20)";
          ctx.lineWidth = isSelected ? 10 : 6;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 2.6 : isHovered ? 2.2 : 1.7;
        if (chaosActive) {
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -elapsedSec * 30;
        }
        ctx.stroke();
        ctx.restore();

        // Directional arrowhead near destination port
        const arrowPt = cubicPoint(0.92, p0, p1, p2, p3);
        const arrowTan = cubicTangent(0.92, p0, p1, p2, p3);
        const angle = Math.atan2(arrowTan.y, arrowTan.x);
        ctx.save();
        ctx.translate(arrowPt.x, arrowPt.y);
        ctx.rotate(angle);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Port connector pins
        for (const pin of [p0, p3]) {
          ctx.fillStyle = "#0C0D10";
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pin.x, pin.y, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Moving signal pulses
        if (!severed && edge.rps > 0) {
          const count = Math.min(5, Math.max(1, Math.round(edge.rps / 10)));
          const speed = Math.max(0.24, Math.min(1.25, 0.72 - edge.p95_ms / 1100));
          for (let i = 0; i < count; i++) {
            const t = (elapsedSec * speed + i / count) % 1;
            const pt = cubicPoint(t, p0, p1, p2, p3);
            ctx.fillStyle = "#F8FAFC";
            ctx.shadowColor = color;
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }

        // Technical tag on midpoint
        const mid = cubicPoint(0.5, p0, p1, p2, p3);
        const label = severed
          ? "RST // SEVERED"
          : chaosActive && edge.chaos.latency_ms > 0
            ? `+${edge.chaos.latency_ms}ms CHAOS`
            : chaosActive && edge.chaos.drop_rate_pct > 0
              ? `${Math.round(edge.chaos.drop_rate_pct)}% DROP`
              : `${edge.p95_ms.toFixed(0)}ms · ${edge.rps.toFixed(1)}/s`;

        ctx.font = '500 10.5px "IBM Plex Mono", monospace';
        const tagW = ctx.measureText(label).width + 16;
        const tagH = 22;
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        roundRectPath(ctx, mid.x - tagW / 2, mid.y - tagH / 2, tagW, tagH, 5);
        ctx.fillStyle = isSelected ? "#171C26" : "#101218";
        ctx.fill();
        ctx.restore();

        roundRectPath(ctx, mid.x - tagW / 2, mid.y - tagH / 2, tagW, tagH, 5);
        ctx.strokeStyle = chaosActive ? color : isSelected || isHovered ? "#22D3EE" : "#272D3B";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = chaosActive ? color : isSelected ? "#22D3EE" : "#CBD5E1";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, mid.x, mid.y + 0.5);
      }

      // Flagship beveled hardware module nodes
      curNodes.forEach((node, idx) => {
        const pos = positionsRef.current[node.id];
        if (!pos) return;
        const tag = protocolTag(node.protocol);
        const isActiveEndpoint = activeNodeIds.has(node.id);
        const isHovered = hoverRef.current.nodeId === node.id;

        ctx.save();
        // Soft elevation shadow
        ctx.shadowColor = isActiveEndpoint ? "rgba(34, 211, 238, 0.22)" : "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = isActiveEndpoint ? 22 : 16;
        ctx.shadowOffsetY = isActiveEndpoint ? 4 : 6;
        roundRectPath(ctx, pos.x, pos.y, NODE_W, NODE_H, NODE_R);
        ctx.fillStyle = "#12141B";
        ctx.fill();
        ctx.restore();

        // Clip header strip neatly inside rounded card
        ctx.save();
        roundRectPath(ctx, pos.x, pos.y, NODE_W, NODE_H, NODE_R);
        ctx.clip();

        // Top rack header strip
        ctx.fillStyle = "#181C26";
        ctx.fillRect(pos.x, pos.y, NODE_W, 24);
        ctx.fillStyle = tag.accent;
        ctx.fillRect(pos.x, pos.y, 3, 24);

        // Header bottom divider
        ctx.fillStyle = "#222836";
        ctx.fillRect(pos.x, pos.y + 24, NODE_W, 1);

        // 1px specular top rim highlight for physical depth
        const rimGrad = ctx.createLinearGradient(pos.x, pos.y, pos.x + NODE_W, pos.y);
        rimGrad.addColorStop(0, "rgba(255,255,255,0.02)");
        rimGrad.addColorStop(0.5, isActiveEndpoint ? "rgba(34,211,238,0.45)" : "rgba(255,255,255,0.16)");
        rimGrad.addColorStop(1, "rgba(255,255,255,0.02)");
        ctx.fillStyle = rimGrad;
        ctx.fillRect(pos.x, pos.y, NODE_W, 1);
        ctx.restore();

        // Outer border stroke
        roundRectPath(ctx, pos.x, pos.y, NODE_W, NODE_H, NODE_R);
        ctx.strokeStyle = isActiveEndpoint
          ? "rgba(34, 211, 238, 0.72)"
          : isHovered
            ? "#3B455C"
            : "#252B39";
        ctx.lineWidth = isActiveEndpoint ? 1.4 : 1;
        ctx.stroke();

        // Protocol glyph + slot index
        drawProtocolGlyph(ctx, tag.kind, pos.x + 10, pos.y + 6, tag.accent);

        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#7D8596";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`0${idx + 1}`, pos.x + 26, pos.y + 12.5);

        ctx.fillStyle = tag.accent;
        ctx.textAlign = "right";
        ctx.fillText(tag.code, pos.x + NODE_W - 10, pos.y + 12.5);

        // Service name & socket address
        ctx.textAlign = "left";
        ctx.fillStyle = "#F1F5F9";
        ctx.font = '600 14px "Space Grotesk", sans-serif';
        ctx.fillText(node.label, pos.x + 12, pos.y + 46);

        ctx.fillStyle = "#7D8596";
        ctx.font = '400 10.5px "IBM Plex Mono", monospace';
        ctx.fillText(node.addr, pos.x + 12, pos.y + 66);

        // Mini glowing activity LED on right bottom
        const pulse = 0.42 + 0.58 * Math.abs(Math.sin(elapsedSec * 3 + idx));
        ctx.fillStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
        ctx.shadowColor = "#22D3EE";
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(pos.x + NODE_W - 12, pos.y + NODE_H - 12, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const toWorldCoords = (e: React.MouseEvent<HTMLCanvasElement>): NodePos => {
    const rect = e.currentTarget.getBoundingClientRect();
    const z = zoomRef.current;
    return {
      x: (e.clientX - rect.left) / z,
      y: (e.clientY - rect.top) / z,
    };
  };

  const hitTestEdge = (pt: NodePos): string | null => {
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
    return bestEdge;
  };

  const hitTestNode = (pt: NodePos): string | null => {
    for (const node of [...nodes].reverse()) {
      const pos = positionsRef.current[node.id];
      if (!pos) continue;
      if (pt.x >= pos.x && pt.x <= pos.x + NODE_W && pt.y >= pos.y && pt.y <= pos.y + NODE_H) {
        return node.id;
      }
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toWorldCoords(e);
    const hitNode = hitTestNode(pt);
    if (hitNode) {
      const pos = positionsRef.current[hitNode];
      dragRef.current = { nodeId: hitNode, offsetX: pt.x - pos.x, offsetY: pt.y - pos.y };
      setCursor("grabbing");
      return;
    }

    const bestEdge = hitTestEdge(pt);
    if (bestEdge) onSelectEdge(bestEdge);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toWorldCoords(e);
    if (dragRef.current) {
      positionsRef.current[dragRef.current.nodeId] = {
        x: Math.max(16, pt.x - dragRef.current.offsetX),
        y: Math.max(16, pt.y - dragRef.current.offsetY),
      };
      return;
    }

    const nodeId = hitTestNode(pt);
    const edgeId = nodeId ? null : hitTestEdge(pt);
    hoverRef.current = { nodeId, edgeId };
    setCursor(nodeId || edgeId ? "pointer" : "grab");
  };

  const handleMouseUp = () => {
    dragRef.current = null;
    setCursor(hoverRef.current.nodeId || hoverRef.current.edgeId ? "pointer" : "grab");
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current = null;
          hoverRef.current = { nodeId: null, edgeId: null };
          setCursor("grab");
        }}
        className="mesh-canvas"
        style={{ cursor }}
      />
      <div className="canvas-controls" role="group" aria-label="Canvas zoom controls">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus size={12} />
        </button>
        <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus size={12} />
        </button>
        <button type="button" onClick={resetLayout} title="Reset layout" aria-label="Reset layout">
          <RotateCcw size={12} />
        </button>
      </div>
    </>
  );
};
