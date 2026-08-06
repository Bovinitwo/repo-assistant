"use client";
import { useEffect, useMemo, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlowProvider,
} from "reactflow";
import dagre from "dagre";
import { DataFlow, FlowNodeKind } from "@/lib/api";
import { Maximize2, X } from "lucide-react";
import "reactflow/dist/style.css";

const KIND_STYLE: Record<
  FlowNodeKind,
  { bg: string; border: string; label: string; icon: string; role: string }
> = {
  input: {
    bg: "#eff6ff",
    border: "#3b82f6",
    label: "#1e40af",
    icon: "🌐",
    role: "输入",
  },
  process: {
    bg: "#f5f3ff",
    border: "#8b5cf6",
    label: "#5b21b6",
    icon: "⚙",
    role: "处理",
  },
  storage: {
    bg: "#f0fdf4",
    border: "#10b981",
    label: "#065f46",
    icon: "🗄",
    role: "存储",
  },
  output: {
    bg: "#fff7ed",
    border: "#f97316",
    label: "#9a3412",
    icon: "📤",
    role: "输出",
  },
};

const NODE_W = 220;
const NODE_H = 88;

function layout(flow: DataFlow) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 32, ranksep: 90, marginx: 20, marginy: 20 });

  flow.nodes.forEach((n) => g.setNode(n.id, { width: NODE_W, height: NODE_H }));
  flow.edges.forEach((e) => {
    if (g.node(e.from) && g.node(e.to)) g.setEdge(e.from, e.to);
  });

  dagre.layout(g);

  const flowNodes = flow.nodes.map((n) => {
    const pos = g.node(n.id) || { x: 0, y: 0 };
    const s = KIND_STYLE[n.kind] || KIND_STYLE.process;
    return {
      id: n.id,
      type: "default",
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div style={{ padding: "6px 4px", textAlign: "left" }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: s.label,
                marginBottom: 2,
              }}
            >
              {s.icon} {s.role}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>
              {n.label}
            </div>
            {n.detail && (
              <div
                style={{
                  fontSize: 10,
                  color: "#64748b",
                  lineHeight: 1.35,
                  whiteSpace: "normal",
                }}
              >
                {n.detail}
              </div>
            )}
          </div>
        ),
      },
      style: {
        width: NODE_W,
        minHeight: NODE_H,
        background: s.bg,
        border: `2px solid ${s.border}`,
        borderRadius: 10,
        padding: 4,
      },
    };
  });

  const flowEdges = flow.edges.map((e, i) => ({
    id: `e${i}`,
    source: e.from,
    target: e.to,
    label: e.data,
    labelStyle: { fontSize: 10, fill: "#0f172a", fontFamily: "ui-monospace" },
    labelBgStyle: { fill: "#ffffff", fillOpacity: 0.95 },
    labelBgPadding: [4, 2] as [number, number],
    labelBgBorderRadius: 4,
    style: { stroke: "#64748b", strokeWidth: 1.5 },
    markerEnd: { type: MarkerType.ArrowClosed, color: "#64748b" },
    type: "smoothstep",
  }));

  return { nodes: flowNodes, edges: flowEdges };
}

export function FlowGraph({
  flow,
  height = 480,
}: {
  flow: DataFlow;
  /** Fixed pixel height, or "fill" to consume 100% of the parent container. */
  height?: number | "fill";
}) {
  const { nodes, edges } = useMemo(() => layout(flow), [flow]);
  const boxStyle: React.CSSProperties =
    height === "fill"
      ? { width: "100%", height: "100%" }
      : { width: "100%", height };
  return (
    <div style={boxStyle}>
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.3}
          maxZoom={1.8}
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

export function FlowLegend() {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
      {(["input", "process", "storage", "output"] as FlowNodeKind[]).map((k) => {
        const s = KIND_STYLE[k];
        return (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ background: s.bg, border: `1.5px solid ${s.border}` }}
            />
            <span>
              {s.icon} {s.role}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function DataFlowExplorer({ flows }: { flows: DataFlow[] }) {
  const [selectedId, setSelectedId] = useState<string>(
    () => flows[0]?.id || ""
  );
  const selected = useMemo(
    () => flows.find((f) => f.id === selectedId) || flows[0],
    [flows, selectedId]
  );

  if (!selected) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {flows.map((f) => (
          <button
            key={f.id}
            onClick={() => setSelectedId(f.id)}
            className={`rounded-md border px-3 py-1 text-xs transition-colors ${
              f.id === selected.id
                ? "border-primary bg-primary/5 text-primary"
                : "border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            {f.name}
          </button>
        ))}
      </div>

      <div className="rounded-md border border-border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{selected.name}：</span>
          {selected.purpose}
        </p>
      </div>

      <ExpandableFlowGraph
        flow={selected}
        height={520}
        title={selected.name}
        subtitle={selected.purpose}
      />

      <FlowLegend />
    </div>
  );
}

/** Local expandable wrapper — lifting the FlowGraph into a fullscreen modal
 *  on demand. Kept here (not in expandable-flow.tsx) because architecture-panel
 *  uses this internal helper via DataFlowExplorer.
 */
function ExpandableFlowGraph({
  flow,
  height,
  title,
  subtitle,
}: {
  flow: DataFlow;
  height: number;
  title?: string;
  subtitle?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="group relative overflow-hidden rounded-md border border-border">
        <button
          onClick={() => setOpen(true)}
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground opacity-70 shadow-sm transition-opacity hover:text-foreground group-hover:opacity-100"
          title="放大查看"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <FlowGraph flow={flow} height={height} />
      </div>

      {open && (
        <FullscreenFlow
          flow={flow}
          title={title}
          subtitle={subtitle}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function FullscreenFlow({
  flow,
  title,
  subtitle,
  onClose,
}: {
  flow: DataFlow;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[85vh] w-[92vw] max-w-[1600px] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between border-b border-border px-5 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-base">📊</span>
              <h2 className="truncate text-sm font-semibold">
                {title || flow.name}
              </h2>
            </div>
            {(subtitle || flow.purpose) && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {subtitle || flow.purpose}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            title="关闭 (ESC)"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-hidden">
          <FlowGraph flow={flow} height="fill" />
        </div>
        <footer className="border-t border-border px-5 py-2">
          <FlowLegend />
        </footer>
      </div>
    </div>
  );
}
