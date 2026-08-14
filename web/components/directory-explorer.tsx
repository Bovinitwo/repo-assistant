"use client";
import { useMemo, useState } from "react";
import { DirectoryNode } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeepDiveSection } from "@/components/deep-dive-section";
import { useT } from "@/lib/i18n";
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FileText,
  ArrowRight,
  ArrowLeft,
  Lightbulb,
  MessageCircle,
} from "lucide-react";

/** Role → color mapping. `match` accepts both Chinese and English tokens so
 *  it works with either-locale LLM output. */
const ROLE_STYLES: { match: string[]; badge: string; dot: string }[] = [
  {
    match: ["接入", "路由", "入口", "web", "前端", "gateway", "api", "route", "controller", "http", "frontend"],
    badge: "bg-blue-100 text-blue-800",
    dot: "bg-blue-500",
  },
  {
    match: ["业务", "引擎", "服务", "编排", "agent", "解析", "分析", "domain", "service", "engine", "orchestr", "parse", "analy"],
    badge: "bg-violet-100 text-violet-800",
    dot: "bg-violet-500",
  },
  {
    match: ["基础", "存储", "数据", "配置", "git", "infra", "storage", "data", "config", "db"],
    badge: "bg-emerald-100 text-emerald-800",
    dot: "bg-emerald-500",
  },
  {
    match: ["组件", "ui", "视图", "component", "view", "widget"],
    badge: "bg-pink-100 text-pink-800",
    dot: "bg-pink-500",
  },
];
const DEFAULT_STYLE = { badge: "bg-slate-100 text-slate-700", dot: "bg-slate-400" };

function styleForRole(role: string) {
  const r = (role || "").toLowerCase();
  for (const s of ROLE_STYLES) {
    if (s.match.some((k) => r.includes(k) || role.includes(k))) return s;
  }
  return DEFAULT_STYLE;
}

interface TreeItem {
  d: DirectoryNode;
  depth: number;
  children: TreeItem[];
}

/** Build a tree from a flat list of paths. Missing intermediate paths are
 *  synthesized as "shadow" nodes so nesting always looks right. */
function buildTree(dirs: DirectoryNode[]): TreeItem[] {
  const normalized = dirs.map((d) => ({
    ...d,
    path: d.path.endsWith("/") ? d.path : d.path + "/",
  }));
  const byPath = new Map<string, DirectoryNode>();
  normalized.forEach((d) => byPath.set(d.path, d));

  // Add shadow parents where needed so the tree is well-formed
  const allPaths = new Set(byPath.keys());
  for (const p of Array.from(allPaths)) {
    const parts = p.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(0, i).join("/") + "/";
      if (!allPaths.has(parent)) {
        allPaths.add(parent);
        byPath.set(parent, {
          path: parent,
          name: parts[i - 1],
          role: "",
          purpose: "",
        });
      }
    }
  }

  const sorted = Array.from(allPaths).sort();

  // Build children mapping
  const childrenOf = new Map<string, string[]>();
  for (const p of sorted) {
    const parts = p.split("/").filter(Boolean);
    if (parts.length === 0) continue;
    if (parts.length === 1) {
      const key = "";
      childrenOf.set(key, [...(childrenOf.get(key) || []), p]);
    } else {
      const parent = parts.slice(0, -1).join("/") + "/";
      childrenOf.set(parent, [...(childrenOf.get(parent) || []), p]);
    }
  }

  function build(path: string, depth: number): TreeItem[] {
    const kids = childrenOf.get(path) || [];
    return kids.map((c) => ({
      d: byPath.get(c)!,
      depth,
      children: build(c, depth + 1),
    }));
  }

  return build("", 0);
}

export function DirectoryExplorer({
  dirs,
  onAsk,
  repoId,
  branch,
  agentId,
}: {
  dirs: DirectoryNode[];
  onAsk?: (question: string) => void;
  repoId?: string;
  branch?: string;
  agentId?: string;
}) {
  const tree = useMemo(() => buildTree(dirs), [dirs]);
  const [selectedPath, setSelectedPath] = useState<string>(() => {
    const first = dirs.find((d) => d.purpose);
    return first ? (first.path.endsWith("/") ? first.path : first.path + "/") : "";
  });
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    // Expand roots by default
    const s = new Set<string>();
    tree.forEach((t) => s.add(t.d.path));
    return s;
  });

  const selected = useMemo(() => {
    const p = selectedPath;
    return dirs.find(
      (d) => (d.path.endsWith("/") ? d.path : d.path + "/") === p
    );
  }, [selectedPath, dirs]);

  function toggle(path: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  return (
    <div className="grid grid-cols-[240px_1fr] gap-4">
      <aside className="max-h-[70vh] overflow-y-auto rounded-md border border-border bg-muted/20 py-2">
        <TreeList
          items={tree}
          expanded={expanded}
          onToggle={toggle}
          selectedPath={selectedPath}
          onSelect={setSelectedPath}
        />
      </aside>

      <div className="min-w-0 rounded-md border border-border bg-background p-5">
        {selected ? (
          <DetailPanel
            dir={selected}
            onAsk={onAsk}
            repoId={repoId}
            branch={branch}
            agentId={agentId}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            <SelectDirHint />
          </p>
        )}
      </div>
    </div>
  );
}

function TreeList({
  items,
  expanded,
  onToggle,
  selectedPath,
  onSelect,
}: {
  items: TreeItem[];
  expanded: Set<string>;
  onToggle: (p: string) => void;
  selectedPath: string;
  onSelect: (p: string) => void;
}) {
  return (
    <ul className="space-y-0.5 text-xs">
      {items.map((item) => (
        <TreeNode
          key={item.d.path}
          item={item}
          expanded={expanded}
          onToggle={onToggle}
          selectedPath={selectedPath}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}

function TreeNode({
  item,
  expanded,
  onToggle,
  selectedPath,
  onSelect,
}: {
  item: TreeItem;
  expanded: Set<string>;
  onToggle: (p: string) => void;
  selectedPath: string;
  onSelect: (p: string) => void;
}) {
  const { d, depth, children } = item;
  const hasChildren = children.length > 0;
  const isOpen = expanded.has(d.path);
  const isSelected = selectedPath === d.path;
  const hasContent = Boolean(d.purpose);
  const style = styleForRole(d.role);

  return (
    <li>
      <div
        role="button"
        onClick={() => {
          if (hasContent) onSelect(d.path);
          if (hasChildren) onToggle(d.path);
        }}
        className={`flex items-center gap-1 rounded px-1.5 py-1 transition-colors ${
          isSelected
            ? "bg-primary/10 text-primary"
            : "text-foreground hover:bg-muted"
        } ${!hasContent ? "text-muted-foreground" : ""}`}
        style={{ paddingLeft: 4 + depth * 12 }}
      >
        {hasChildren ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggle(d.path);
            }}
            className="flex-shrink-0"
          >
            {isOpen ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="w-3" />
        )}
        {hasChildren && isOpen ? (
          <FolderOpen className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
        ) : (
          <Folder className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
        )}
        <span
          className="min-w-0 flex-1 truncate font-mono"
          title={d.path}
        >
          {d.name}
        </span>
        {d.role && (
          <span
            className={`ml-1 h-1.5 w-1.5 flex-shrink-0 rounded-full ${style.dot}`}
            title={d.role}
          />
        )}
      </div>
      {hasChildren && isOpen && (
        <ul className="space-y-0.5">
          {children.map((c) => (
            <TreeNode
              key={c.d.path}
              item={c}
              expanded={expanded}
              onToggle={onToggle}
              selectedPath={selectedPath}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function DetailPanel({
  dir,
  onAsk,
  repoId,
  branch,
  agentId,
}: {
  dir: DirectoryNode;
  onAsk?: (q: string) => void;
  repoId?: string;
  branch?: string;
  agentId?: string;
}) {
  const style = styleForRole(dir.role);
  const files = dir.files || dir.key_files?.map((n) => ({ name: n, summary: "" })) || [];
  const { locale } = useT();
  const question =
    locale === "zh"
      ? `详细讲讲 \`${dir.path}\` 这个目录：它承担什么职责？内部关键文件是怎么协作的？读代码时从哪个文件开始最好？`
      : `Please explain the \`${dir.path}\` directory in detail: what is it responsible for? How do its key files cooperate? Which file is the best starting point when reading its code?`;
  const L =
    locale === "zh"
      ? {
          mental: "心智模型：",
          problem: "解决什么问题",
          details: "详细说明",
          upstream: "上游（被谁用）",
          downstream: "下游（用了谁）",
          files: "文件清单",
          edits: "常见修改场景",
          discuss: "在对话框中深入讨论",
          dirContext: (p: string, r: string, purp: string) =>
            `目录 ${p} (${r}): ${purp}`,
        }
      : {
          mental: "Mental model: ",
          problem: "Problem it solves",
          details: "Details",
          upstream: "Upstream (who uses it)",
          downstream: "Downstream (what it uses)",
          files: "File list",
          edits: "Typical edit scenarios",
          discuss: "Discuss in chat",
          dirContext: (p: string, r: string, purp: string) =>
            `Directory ${p} (${r}): ${purp}`,
        };

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-all font-mono text-sm font-semibold">
            {dir.path}
          </span>
          {dir.role && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.badge}`}
            >
              {dir.role}
            </span>
          )}
        </div>
        {dir.purpose && (
          <p className="mt-1 text-xs text-muted-foreground">{dir.purpose}</p>
        )}
      </div>

      {dir.mental_model && (
        <div className="rounded-md border border-primary/20 bg-primary/5 p-2 text-xs">
          <span className="mr-1 font-semibold text-primary">{L.mental}</span>
          {dir.mental_model}
        </div>
      )}

      {dir.problem_solved && (
        <section>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {L.problem}
          </h4>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {dir.problem_solved}
          </p>
        </section>
      )}

      {!dir.problem_solved && dir.description && (
        <section>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {L.details}
          </h4>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {dir.description}
          </p>
        </section>
      )}

      {(dir.upstream?.length || dir.downstream?.length) && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {dir.upstream && dir.upstream.length > 0 && (
            <div>
              <h4 className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <ArrowLeft className="h-3 w-3" /> {L.upstream}
              </h4>
              <ul className="space-y-0.5">
                {dir.upstream.map((u) => (
                  <li key={u} className="break-all font-mono text-[11px] text-blue-700">
                    ← {u}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {dir.downstream && dir.downstream.length > 0 && (
            <div>
              <h4 className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <ArrowRight className="h-3 w-3" /> {L.downstream}
              </h4>
              <ul className="space-y-0.5">
                {dir.downstream.map((u) => (
                  <li key={u} className="break-all font-mono text-[11px] text-emerald-700">
                    → {u}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {files.length > 0 && (
        <section>
          <h4 className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <FileText className="h-3 w-3" /> {L.files}
          </h4>
          <ul className="space-y-1">
            {files.map((f, i) => (
              <li
                key={`${f.name}-${i}`}
                className="rounded border border-border bg-muted/30 p-2 text-xs"
              >
                <div className="font-mono font-medium">{f.name}</div>
                {f.summary && (
                  <div className="mt-0.5 text-muted-foreground">{f.summary}</div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {dir.typical_edits && dir.typical_edits.length > 0 && (
        <section>
          <h4 className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Lightbulb className="h-3 w-3" /> {L.edits}
          </h4>
          <ul className="space-y-1 text-xs">
            {dir.typical_edits.map((e, i) => (
              <li
                key={i}
                className="flex gap-2 rounded border border-border bg-amber-50/40 p-2"
              >
                <span className="flex-shrink-0 text-amber-600">·</span>
                <span>{e}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="border-t border-border pt-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onAsk?.(question)}
          disabled={!onAsk}
        >
          <MessageCircle className="h-3.5 w-3.5" /> {L.discuss}
        </Button>
      </div>

      {repoId && branch && agentId && (
        <DeepDiveSection
          repoId={repoId}
          branch={branch}
          agentId={agentId}
          kind="directory"
          entityRef={dir.path}
          context={L.dirContext(dir.path, dir.role || "", dir.purpose || "")}
        />
      )}
    </div>
  );
}

function SelectDirHint() {
  const { locale } = useT();
  return <>{locale === "zh" ? "选一个目录看详情" : "Pick a directory to see details"}</>;
}
