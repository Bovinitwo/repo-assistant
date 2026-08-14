"use client";
import { useMemo } from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlowProvider,
} from "reactflow";
import dagre from "dagre";
import { DomainEdge, DomainNode } from "@/lib/api";
import "reactflow/dist/style.css";

const LAYER_COLORS: Record<string, { bg: string; border: string; label: string }> = {
  // Chinese layer labels (from Chinese-locale LLM output)
  接入层: { bg: "#eff6ff", border: "#3b82f6", label: "#1e40af" },
  业务层: { bg: "#f5f3ff", border: "#8b5cf6", label: "#5b21b6" },
  基础设施: { bg: "#f0fdf4", border: "#10b981", label: "#065f46" },
  // English layer labels (from English-locale LLM output)
  "access layer": { bg: "#eff6ff", border: "#3b82f6", label: "#1e40af" },
  "business layer": { bg: "#f5f3ff", border: "#8b5cf6", label: "#5b21b6" },
  infrastructure: { bg: "#f0fdf4", border: "#10b981", label: "#065f46" },
};
const DEFAULT_COLOR = { bg: "#f8fafc", border: "#94a3b8", label: "#334155" };

const NODE_W = 240;
const NODE_H = 96;

function layout(
  domains: DomainNode[],
  edges: DomainEdge[]
): { nodes: any[]; edges: any[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 40, ranksep: 80, marginx: 20, marginy: 20 });

  domains.forEach((d) => g.setNode(d.id, { width: NODE_W, height: NODE_H }));
  edges.forEach((e) => {
    if (g.node(e.from) && g.node(e.to)) g.setEdge(e.from, e.to);
  });

  dagre.layout(g);

  const flowNodes = domains.map((d) => {
    const pos = g.node(d.id) || { x: 0, y: 0 };
    const color = LAYER_COLORS[(d.layer || "").toLowerCase()] || LAYER_COLORS[d.layer] || DEFAULT_COLOR;
    return {
      id: d.id,
      type: "default",
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
      data: {
        label: (
          <div style={{ padding: "6px 4px" }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: color.label,
                marginBottom: 4,
              }}
            >
              {d.layer || "—"}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>
              {d.name}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "#64748b",
                lineHeight: 1.3,
                whiteSpace: "normal",
              }}
            >
              {d.purpose}
            </div>
          </div>
        ),
      },
      style: {
        width: NODE_W,
        minHeight: NODE_H,
        background: color.bg,
        border: `2px solid ${color.border}`,
        borderRadius: 10,
        padding: 6,
      },
    };
  });

  const flowEdges = edges.map((e, i) => ({
    id: `e${i}`,
    source: e.from,
    target: e.to,
    label: e.kind,
    labelStyle: { fontSize: 10, fill: "#64748b" },
    labelBgStyle: { fill: "#ffffff" },
    style: { stroke: "#94a3b8", strokeWidth: 1.5 },
    markerEnd: { type: MarkerType.ArrowClosed, color: "#94a3b8" },
    animated: false,
  }));

  return { nodes: flowNodes, edges: flowEdges };
}

export function DomainFlow({
  domains,
  edges,
}: {
  domains: DomainNode[];
  edges: DomainEdge[];
}) {
  const { nodes, edges: rfEdges } = useMemo(
    () => layout(domains, edges),
    [domains, edges]
  );

  return (
    <div style={{ width: "100%", height: 480 }}>
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodes}
          edges={rfEdges}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.3}
          maxZoom={1.6}
          nodesDraggable
          panOnDrag
          zoomOnScroll
        >
          <Background gap={16} size={1} color="#e2e8f0" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
