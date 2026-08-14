"use client";
import { useMemo, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlowProvider,
  Node,
  Edge,
} from "reactflow";
import dagre from "dagre";
import { Concept } from "@/lib/api";
import { DeepDiveSection } from "@/components/deep-dive-section";
import { useT } from "@/lib/i18n";
import "reactflow/dist/style.css";

const KIND_STYLE: Record<
  string,
  { bg: string; border: string; label: string; badgeBg: string; badgeFg: string }
> = {
  Entity: {
    bg: "#eff6ff",
    border: "#3b82f6",
    label: "#1e40af",
    badgeBg: "#3b82f6",
    badgeFg: "#ffffff",
  },
  Interface: {
    bg: "#f5f3ff",
    border: "#8b5cf6",
    label: "#5b21b6",
    badgeBg: "#8b5cf6",
    badgeFg: "#ffffff",
  },
  ValueObject: {
    bg: "#ecfeff",
    border: "#06b6d4",
    label: "#155e75",
    badgeBg: "#06b6d4",
    badgeFg: "#ffffff",
  },
  Enum: {
    bg: "#fffbeb",
    border: "#f59e0b",
    label: "#92400e",
    badgeBg: "#f59e0b",
    badgeFg: "#ffffff",
  },
  Service: {
    bg: "#f0fdf4",
    border: "#10b981",
    label: "#065f46",
    badgeBg: "#10b981",
    badgeFg: "#ffffff",
  },
};
const DEFAULT_KIND = {
  bg: "#f8fafc",
  border: "#94a3b8",
  label: "#334155",
  badgeBg: "#94a3b8",
  badgeFg: "#ffffff",
};

const NODE_W = 210;
const NODE_H = 104;

function layout(
  concepts: Concept[],
  selectedName: string | null
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 32, ranksep: 60, marginx: 20, marginy: 20 });

  concepts.forEach((c) => g.setNode(c.name, { width: NODE_W, height: NODE_H }));

  const rawEdges: { from: string; to: string; kind: string }[] = [];
  concepts.forEach((c) => {
    (c.relations || []).forEach((r) => {
      if (g.node(r.to)) {
        rawEdges.push({ from: c.name, to: r.to, kind: r.kind });
      }
    });
  });
  rawEdges.forEach((e) => g.setEdge(e.from, e.to));
  dagre.layout(g);

  const flowNodes: Node[] = concepts.map((c) => {
    const pos = g.node(c.name) || { x: 0, y: 0 };
    const s = KIND_STYLE[c.kind] || DEFAULT_KIND;
    const isSelected = c.name === selectedName;
    return {
      id: c.name,
      type: "default",
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
      data: {
        label: (
          <div style={{ padding: "4px", textAlign: "left" }}>
            <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.2 }}>
              {c.name}
            </div>
            {c.zh_name && (
              <div
                style={{
                  fontSize: 11,
                  color: s.label,
                  fontWeight: 500,
                  marginTop: 1,
                  lineHeight: 1.2,
                }}
              >
                {c.zh_name}
              </div>
            )}
            <span
              style={{
                display: "inline-block",
                fontSize: 9,
                fontWeight: 700,
                padding: "1px 5px",
                borderRadius: 6,
                background: s.badgeBg,
                color: s.badgeFg,
                marginTop: 3,
              }}
            >
              {c.kind}
            </span>
            {c.file && (
              <div
                style={{
                  fontSize: 9,
                  color: "#64748b",
                  marginTop: 3,
                  fontFamily: "ui-monospace,SFMono-Regular,Menlo,Monaco",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {c.file}
                {c.line ? `:${c.line}` : ""}
              </div>
            )}
          </div>
        ),
      },
      style: {
        width: NODE_W,
        minHeight: NODE_H,
        background: s.bg,
        border: `${isSelected ? 3 : 2}px solid ${s.border}`,
        borderRadius: 10,
        padding: 4,
        boxShadow: isSelected ? `0 0 0 3px ${s.border}33` : undefined,
      },
    };
  });

  const flowEdges: Edge[] = rawEdges.map((e, i) => ({
    id: `e${i}`,
    source: e.from,
    target: e.to,
    label: e.kind,
    labelStyle: { fontSize: 9, fill: "#0f172a", fontFamily: "ui-monospace" },
    labelBgStyle: { fill: "#ffffff", fillOpacity: 0.9 },
    labelBgPadding: [3, 1] as [number, number],
    labelBgBorderRadius: 3,
    style: { stroke: "#94a3b8", strokeWidth: 1.5 },
    markerEnd: { type: MarkerType.ArrowClosed, color: "#94a3b8" },
    type: "smoothstep",
  }));

  return { nodes: flowNodes, edges: flowEdges };
}

export function ConceptGraph({
  concepts,
  repoId,
  branch,
  agentId,
}: {
  concepts: Concept[];
  repoId?: string;
  branch?: string;
  agentId?: string;
}) {
  const { locale } = useT();
  const conceptByName = useMemo(() => {
    const m = new Map<string, Concept>();
    concepts.forEach((c) => m.set(c.name, c));
    return m;
  }, [concepts]);

  const [selectedName, setSelectedName] = useState<string | null>(
    concepts[0]?.name || null
  );
  const selected = selectedName ? conceptByName.get(selectedName) || null : null;

  const { nodes, edges } = useMemo(
    () => layout(concepts, selectedName),
    [concepts, selectedName]
  );

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_300px]">
      <div className="overflow-hidden rounded-md border border-border bg-background">
        <div style={{ width: "100%", height: 520 }}>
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
              onNodeClick={(_e, n) => setSelectedName(n.id)}
            >
              <Background gap={16} size={1} color="#e2e8f0" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </ReactFlowProvider>
        </div>
      </div>

      <aside className="rounded-md border border-border bg-background p-3">
        {selected ? (
          <>
            <ConceptDetail c={selected} />
            {repoId && branch && agentId && (
              <DeepDiveSection
                repoId={repoId}
                branch={branch}
                agentId={agentId}
                kind="concept"
                entityRef={selected.name}
                context={`${selected.kind} ${selected.name}${
                  selected.zh_name ? ` (${selected.zh_name})` : ""
                }: ${selected.purpose || ""}`}
              />
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {locale === "zh" ? "点击节点查看详情" : "Click a node for details"}
          </p>
        )}
      </aside>

      <div className="col-span-full flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        {(["Entity", "Interface", "ValueObject", "Enum", "Service"] as const).map(
          (k) => {
            const s = KIND_STYLE[k];
            return (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ background: s.bg, border: `1.5px solid ${s.border}` }}
                />
                <span>{k}</span>
              </span>
            );
          }
        )}
      </div>
    </div>
  );
}

function ConceptDetail({ c }: { c: Concept }) {
  const { locale } = useT();
  const s = KIND_STYLE[c.kind] || DEFAULT_KIND;
  const L =
    locale === "zh"
      ? {
          analogy: "类比：",
          without_it: "没有它会怎样：",
          vs: "对比：",
          fields: "字段",
          example: "典型用法",
          relations: "关系",
          why_key: "为什么关键",
        }
      : {
          analogy: "Analogy: ",
          without_it: "If removed: ",
          vs: "vs: ",
          fields: "Fields",
          example: "Typical usage",
          relations: "Relations",
          why_key: "Why it matters",
        };
  return (
    <div className="space-y-3 text-xs">
      <div>
        <div className="font-mono text-sm font-semibold">{c.name}</div>
        {c.zh_name && (
          <div className="text-xs font-medium" style={{ color: s.label }}>
            {c.zh_name}
          </div>
        )}
        <span
          className="mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
          style={{ background: s.badgeBg, color: s.badgeFg }}
        >
          {c.kind}
        </span>
        {c.file && (
          <p className="mt-1 font-mono text-[10px] text-muted-foreground">
            {c.file}
            {c.line ? `:${c.line}` : ""}
          </p>
        )}
      </div>

      {c.purpose && <p className="leading-relaxed">{c.purpose}</p>}

      {c.analogy && (
        <div className="rounded-md border border-primary/20 bg-primary/5 p-2 text-[11px]">
          <span className="mr-1 font-semibold text-primary">{L.analogy}</span>
          {c.analogy}
        </div>
      )}

      {c.without_it && (
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2 text-[11px]">
          <span className="mr-1 font-semibold text-amber-700">{L.without_it}</span>
          {c.without_it}
        </div>
      )}

      {c.vs && (
        <div className="rounded-md border border-border bg-muted/40 p-2 text-[11px]">
          <span className="mr-1 font-semibold">{L.vs}</span>
          {c.vs}
        </div>
      )}

      {c.fields && c.fields.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {L.fields}
          </p>
          <p className="mt-1 break-all font-mono text-[11px]">
            {c.fields.slice(0, 20).join(" · ")}
            {c.fields.length > 20 && " …"}
          </p>
        </div>
      )}

      {c.code_snippet && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {L.example}
          </p>
          <pre className="mt-1 overflow-x-auto rounded bg-slate-900 p-2 text-[10px] leading-relaxed text-slate-100">
            {c.code_snippet}
          </pre>
        </div>
      )}

      {c.relations && c.relations.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {L.relations}
          </p>
          <ul className="mt-1 space-y-1">
            {c.relations.map((r, i) => (
              <li
                key={i}
                className="flex items-center gap-1.5 font-mono text-[11px]"
              >
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {r.kind}
                </span>
                <span>→</span>
                <span className="font-semibold">{r.to}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {c.why_key && (
        <div className="border-t border-border pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {L.why_key}
          </p>
          <p className="mt-1 leading-relaxed">{c.why_key}</p>
        </div>
      )}
    </div>
  );
}
