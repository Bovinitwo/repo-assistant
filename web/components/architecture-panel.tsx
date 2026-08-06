"use client";
import { useEffect, useRef, useState } from "react";
import {
  api,
  AgentInfo,
  ApiError,
  RepoAnalysis,
  RepoSummary,
  DirectoryNode,
  displayError,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DomainFlow } from "@/components/domain-flow";
import { DirectoryExplorer } from "@/components/directory-explorer";
import { DataFlowExplorer } from "@/components/data-flow-explorer";
import { ConceptGraph } from "@/components/concept-graph";
import { FlowFavoritesCard } from "@/components/flow-favorites-card";
import { formatTime } from "@/lib/utils";
import {
  Play,
  Loader2,
  RefreshCw,
  FileCode,
  Boxes,
  AlertTriangle,
  Sparkles,
  FolderTree,
  Square,
  Waves,
  Star,
} from "lucide-react";

const KIND_STYLES: Record<
  string,
  { badge: string; border: string; bg: string }
> = {
  Entity: {
    badge: "bg-blue-100 text-blue-800",
    border: "border-blue-200",
    bg: "bg-blue-50/40",
  },
  Interface: {
    badge: "bg-purple-100 text-purple-800",
    border: "border-purple-200",
    bg: "bg-purple-50/40",
  },
  ValueObject: {
    badge: "bg-cyan-100 text-cyan-800",
    border: "border-cyan-200",
    bg: "bg-cyan-50/40",
  },
  Enum: {
    badge: "bg-amber-100 text-amber-800",
    border: "border-amber-200",
    bg: "bg-amber-50/40",
  },
  Service: {
    badge: "bg-emerald-100 text-emerald-800",
    border: "border-emerald-200",
    bg: "bg-emerald-50/40",
  },
};
const DEFAULT_KIND_STYLE = {
  badge: "bg-slate-100 text-slate-700",
  border: "border-slate-200",
  bg: "bg-slate-50/40",
};

export function ArchitecturePanel({
  repo,
  onAskChat,
  onStreamSession,
  favoritesRefreshKey,
}: {
  repo: RepoSummary;
  onAskChat?: (question: string) => void;
  onStreamSession?: (sessionId: string, label: string) => void;
  favoritesRefreshKey?: number;
}) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [analysis, setAnalysis] = useState<RepoAnalysis | null>(null);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDirty, setErrorDirty] = useState<any | null>(null);
  const pollRef = useRef<number | null>(null);

  const branchKey = repo.current_branch || repo.default_branch || "";

  useEffect(() => {
    api.listAgents().then((list) => {
      setAgents(list);
      if (list[0]) setSelectedAgent(list[0].id);
    });
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [repo.id]);

  // Fetch the latest analysis every time the branch changes. Empty state
  // (no result) is meaningful — it means the current branch hasn't been
  // analyzed yet, so the UI shows a fresh "分析仓库" button.
  useEffect(() => {
    setAnalysis(null);
    if (pollRef.current) window.clearInterval(pollRef.current);
    if (!branchKey) return;
    api
      .latestAnalysis(repo.id, branchKey)
      .then((a) => {
        if (a) {
          setAnalysis(a);
          if (a.status === "running" || a.status === "pending") {
            startPolling(a.id);
          }
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.id, branchKey]);

  function startPolling(analysisId: string) {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const a = await api.getAnalysis(analysisId);
        setAnalysis(a);
        if (a.status !== "running" && a.status !== "pending") {
          if (pollRef.current) window.clearInterval(pollRef.current);
        }
      } catch {}
    }, 1500);
  }

  async function start(sections?: string[]) {
    setStarting(true);
    setError(null);
    setErrorDirty(null);
    try {
      const a = await api.startAnalysis(repo.id, selectedAgent, sections);
      setAnalysis(a);
      // Pipe the analysis's agent session into the chat panel so the user
      // sees Claude's tool_use / thinking / text streaming in real time.
      if (a.agent_session_id && onStreamSession) {
        const label = sections && sections.length > 0
          ? `🔍 分析 ${sections.join("、")} · ${repo.name}`
          : `🔍 分析仓库架构 · ${repo.name}`;
        onStreamSession(a.agent_session_id, label);
      }
      startPolling(a.id);
    } catch (e) {
      setError(displayError(e));
      if (e instanceof ApiError && e.detail && typeof e.detail === "object") {
        const d = e.detail as any;
        if (d.dirty) setErrorDirty(d.dirty);
      }
    } finally {
      setStarting(false);
    }
  }

  async function stop() {
    if (!analysis) return;
    if (!confirm("确定停止当前分析？已产生的分析进度会丢失。")) return;
    setStopping(true);
    try {
      const a = await api.cancelAnalysis(analysis.id);
      setAnalysis(a);
    } catch (e) {
      setError(displayError(e));
    } finally {
      setStopping(false);
    }
  }

  const running = analysis && (analysis.status === "running" || analysis.status === "pending");
  const canRerun = !running;
  const domains = analysis?.domains?.domains || [];
  const edges = analysis?.domains?.edges || [];
  const concepts = analysis?.concepts?.concepts || [];
  const directories = analysis?.directories?.directories || [];
  const flows = analysis?.flows?.flows || [];

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 font-semibold">
                <Sparkles className="h-4 w-4 text-primary" />
                架构分析
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                通过 code agent 生成服务领域架构图 + 关键概念清单。
                分析当前 worktree（含未提交/未追踪的内容）；
                结束后自动 revert 分析期间<strong>新出现</strong>的变更。
                如果 agent 意外改到你已有 WIP 的文件，为避免破坏工作，
                我们不会自动 revert 那类文件（你可以 <code>git diff</code> 后手动 checkout）。
              </p>
              {analysis && (
                <p className="mt-2 text-xs text-muted-foreground">
                  上次分析：{formatTime(analysis.started_at)}
                  {analysis.analyzed_sha && (
                    <span className="ml-1 font-mono">
                      ({analysis.analyzed_sha.slice(0, 8)})
                    </span>
                  )}
                  {" · "}
                  用 <span className="font-mono">{analysis.agent_id}</span>
                  {" · "}
                  <Badge
                    variant={
                      analysis.status === "succeeded"
                        ? "success"
                        : analysis.status === "failed"
                        ? "danger"
                        : "warning"
                    }
                  >
                    {analysis.status}
                  </Badge>
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="flex flex-wrap justify-end gap-1">
                {agents.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setSelectedAgent(a.id)}
                    disabled={!!running}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      selectedAgent === a.id
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border hover:bg-muted"
                    } ${running ? "cursor-not-allowed opacity-50" : ""}`}
                  >
                    {a.display_name}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  onClick={() => start()}
                  disabled={starting || !!running || !selectedAgent}
                >
                  {starting || running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : analysis ? (
                    <RefreshCw className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {starting
                    ? "启动中..."
                    : running
                    ? "分析中..."
                    : analysis
                    ? "重新分析（全部）"
                    : "分析仓库"}
                </Button>
                {running && (
                  <Button
                    variant="destructive"
                    onClick={stop}
                    disabled={stopping || !analysis}
                  >
                    {stopping ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                    {stopping ? "停止中..." : "停止"}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {repo.is_clean === false && !running && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <p>
                当前工作区有未提交变更 —— 分析<strong>会</strong>包含这些内容；分析结束后只 revert 分析期间新产生的变更，你已有的 WIP 会保留。
              </p>
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <p className="whitespace-pre-wrap">{error}</p>
              {errorDirty && (
                <details className="mt-2">
                  <summary className="cursor-pointer">工作区未提交/未追踪的文件</summary>
                  <ul className="mt-1 max-h-32 overflow-y-auto font-mono">
                    {[...(errorDirty.modified || []), ...(errorDirty.untracked || [])]
                      .slice(0, 40)
                      .map((f: string) => (
                        <li key={f}>· {f}</li>
                      ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {analysis?.status === "failed" && analysis.error && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
              <p className="font-medium">分析失败</p>
              <p className="mt-1">{analysis.error}</p>
            </div>
          )}

          {running && (
            <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-2 text-xs text-primary">
              💬 分析过程已在右侧「代码对话」实时播报（工具调用 / 思考 / 结果）
            </div>
          )}
        </CardContent>
      </Card>

      {domains.length > 0 && (
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Boxes className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">服务领域架构</h3>
              <Badge variant="outline">{domains.length} 领域</Badge>
              <Badge variant="outline">{edges.length} 依赖</Badge>
              <SectionRegenButton
                section="domains"
                disabled={!!running || !selectedAgent}
                onClick={() => start(["domains"])}
              />
            </div>
            <div className="overflow-hidden rounded-md border border-border">
              <DomainFlow domains={domains} edges={edges} />
            </div>
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-muted-foreground">
                领域详情列表
              </summary>
              <ul className="mt-2 space-y-2">
                {domains.map((d) => (
                  <li
                    key={d.id}
                    className="rounded-md border border-border p-3"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{d.layer}</Badge>
                      <span className="font-semibold">{d.name}</span>
                      <span className="font-mono text-muted-foreground">
                        {d.id}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{d.purpose}</p>
                    {d.key_files && d.key_files.length > 0 && (
                      <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                        {d.key_files.slice(0, 5).join(" · ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </CardContent>
        </Card>
      )}

      {directories.length > 0 && (
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">关键目录结构</h3>
              <Badge variant="outline">{directories.length}</Badge>
              <span className="text-xs text-muted-foreground">
                点左侧目录查看详情
              </span>
              <SectionRegenButton
                section="directories"
                disabled={!!running || !selectedAgent}
                onClick={() => start(["directories"])}
              />
            </div>
            <DirectoryExplorer dirs={directories} onAsk={onAskChat} />
          </CardContent>
        </Card>
      )}

      {flows.length > 0 && (
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Waves className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">关键数据流</h3>
              <Badge variant="outline">{flows.length}</Badge>
              <span className="text-xs text-muted-foreground">
                切换上面的标签查看不同场景的数据流转
              </span>
              <SectionRegenButton
                section="flows"
                disabled={!!running || !selectedAgent}
                onClick={() => start(["flows"])}
              />
            </div>
            <DataFlowExplorer flows={flows} />
          </CardContent>
        </Card>
      )}

      {concepts.length > 0 && (
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <FileCode className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">服务内部关键概念</h3>
              <Badge variant="outline">{concepts.length}</Badge>
              <span className="text-xs text-muted-foreground">
                点节点查看详情
              </span>
              <SectionRegenButton
                section="concepts"
                disabled={!!running || !selectedAgent}
                onClick={() => start(["concepts"])}
              />
            </div>
            <ConceptGraph concepts={concepts} />
          </CardContent>
        </Card>
      )}

      {!analysis && !starting && (
        <Card>
          <CardContent className="p-8 text-center">
            <Sparkles className="mx-auto mb-3 h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">
              还没分析过这个仓库。选一个 agent，点"分析仓库"开始。
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" />
            <h3 className="font-semibold">收藏的流程图</h3>
            <span className="text-xs text-muted-foreground">
              分支内独立 · 从对话框收藏
            </span>
          </div>
          <FlowFavoritesCard
            repoId={repo.id}
            branch={branchKey}
            refreshKey={favoritesRefreshKey}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/** Small "regenerate this section only" pill sitting in each analysis card's
 *  header. Uses the currently-selected agent and triggers a partial analysis
 *  via `sections=[...]`. */
function SectionRegenButton({
  section,
  disabled,
  onClick,
}: {
  section: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={`只重新生成"${labelOf(section)}"（不动其他区块，省 token 和时间）`}
      className="ml-auto inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
    >
      <RefreshCw className="h-3 w-3" />
      仅重新生成
    </button>
  );
}

function labelOf(section: string): string {
  switch (section) {
    case "domains":
      return "服务领域架构";
    case "concepts":
      return "服务内部关键概念";
    case "directories":
      return "关键目录结构";
    case "flows":
      return "关键数据流";
    default:
      return section;
  }
}
