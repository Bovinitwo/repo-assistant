"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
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
import { OverviewCard } from "@/components/overview-card";
import { ExportCardButton } from "@/components/export-card-button";
import {
  ExportAnalysisZipButton,
  type AnalysisExportTargetRef,
} from "@/components/export-analysis-zip-button";
import { ArchitectureInsightsCard } from "@/components/architecture-insights-card";
import { ShareCardExportTargets } from "@/components/share-cards/share-card-export-targets";
import { deriveArchitectureInsights } from "@/lib/architecture-insights";
import {
  composeActiveAnalysis,
  createAnalysisRequestGate,
  startAnalysisPoller,
} from "@/lib/analysis-run";
import { SHARE_ANALYSIS_ZIP_TARGETS } from "@/lib/export-analysis-zip";
import {
  buildShareDeckModel,
  type ShareCardKey,
} from "@/lib/share-deck";
import { formatTime } from "@/lib/utils";
import { useT, type Locale } from "@/lib/i18n";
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
  MessageCircle,
  Lightbulb,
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

// Section labels for buttons / titles / prefill messages.
const SECTION_LABELS: Record<Locale, Record<string, string>> = {
  en: {
    overview: "5-Minute Onboarding",
    domains: "Service Domains",
    insights: "Architecture Key Ideas",
    concepts: "Key Concepts",
    directories: "Directory Map",
    flows: "Data Flows",
  },
  zh: {
    overview: "5 分钟入门",
    domains: "服务领域架构",
    insights: "服务架构关键思想",
    concepts: "服务内部关键概念",
    directories: "关键目录结构",
    flows: "关键数据流",
  },
};

export function ArchitecturePanel({
  repo,
  onAskChat,
  onStreamSession,
  favoritesRefreshKey,
}: {
  repo: RepoSummary;
  onAskChat?: (question: string, caretHint?: string) => void;
  onStreamSession?: (sessionId: string, label: string) => void;
  favoritesRefreshKey?: number;
}) {
  const { t, locale } = useT();
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [analysis, setAnalysis] = useState<RepoAnalysis | null>(null);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDirty, setErrorDirty] = useState<any | null>(null);
  const pollRef = useRef<ReturnType<typeof startAnalysisPoller> | null>(null);
  const requestGateRef = useRef(createAnalysisRequestGate());
  const overviewExportRef = useRef<HTMLDivElement>(null);
  const domainsExportRef = useRef<HTMLDivElement>(null);
  const insightsExportRef = useRef<HTMLDivElement>(null);
  const directoriesExportRef = useRef<HTMLDivElement>(null);
  const flowsExportRef = useRef<HTMLDivElement>(null);
  const conceptsExportRef = useRef<HTMLDivElement>(null);
  const shareCardNodesRef = useRef<
    Partial<Record<ShareCardKey, HTMLElement>>
  >({});

  const branchKey = repo.current_branch || repo.default_branch || "";
  const registerShareCardTarget = useCallback(
    (key: ShareCardKey, node: HTMLElement | null) => {
      if (node) shareCardNodesRef.current[key] = node;
      else delete shareCardNodesRef.current[key];
    },
    [],
  );

  useEffect(() => {
    api.listAgents().then((list) => {
      const selected = list.find((agent) => agent.is_default) || list[0];
      if (selected) setSelectedAgent(selected.id);
    });
    return () => {
      pollRef.current?.stop();
      pollRef.current = null;
    };
  }, [repo.id]);

  useEffect(() => {
    setAnalysis(null);
    setStarting(false);
    setStopping(false);
    pollRef.current?.stop();
    pollRef.current = null;
    if (!branchKey) return;
    const isCurrentRequest = requestGateRef.current.next();
    api
      .latestAnalysis(repo.id, branchKey)
      .then((a) => {
        if (!isCurrentRequest()) return;
        if (a) {
          setAnalysis(a);
          if (a.status === "running" || a.status === "pending") {
            startPolling(a.id);
          }
        }
      })
      .catch(() => {});
    return () => requestGateRef.current.invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.id, branchKey]);

  useEffect(() => {
    if (!branchKey) return;
    function onEdited(e: Event) {
      const detail = (e as CustomEvent).detail || {};
      if (detail.repoId !== repo.id) return;
      if (detail.branch !== branchKey) return;
      api
        .latestAnalysis(repo.id, branchKey)
        .then((a) => a && setAnalysis(a))
        .catch(() => {});
    }
    window.addEventListener("analysis-edited", onEdited);
    return () => window.removeEventListener("analysis-edited", onEdited);
  }, [repo.id, branchKey]);

  function startPolling(analysisId: string) {
    pollRef.current?.stop();
    pollRef.current = startAnalysisPoller({
      analysisId,
      getAnalysis: api.getAnalysis,
      onUpdate: (active) => {
        setAnalysis((current) => composeActiveAnalysis(active, current));
      },
    });
  }

  async function start(sections?: string[]) {
    const isCurrentRequest = requestGateRef.current.next();
    setStarting(true);
    setError(null);
    setErrorDirty(null);
    try {
      const a = await api.startAnalysis(repo.id, selectedAgent, sections);
      if (!isCurrentRequest()) return;
      if (a.agent_session_id && onStreamSession) {
        const label =
          sections && sections.length > 0
            ? locale === "zh"
              ? `🔍 分析 ${sections.join("、")} · ${repo.name}`
              : `🔍 Analyzing ${sections.join(", ")} · ${repo.name}`
            : locale === "zh"
            ? `🔍 分析仓库架构 · ${repo.name}`
            : `🔍 Analyzing architecture · ${repo.name}`;
        onStreamSession(a.agent_session_id, label);
      }
      setAnalysis((current) => composeActiveAnalysis(a, current));
      startPolling(a.id);
    } catch (e) {
      if (!isCurrentRequest()) return;
      setError(displayError(e));
      if (e instanceof ApiError && e.detail && typeof e.detail === "object") {
        const d = e.detail as any;
        if (d.dirty) setErrorDirty(d.dirty);
      }
    } finally {
      if (isCurrentRequest()) setStarting(false);
    }
  }

  async function stop() {
    if (!analysis) return;
    const stopMsg =
      locale === "zh"
        ? "确定停止当前分析？已产生的分析进度会丢失。"
        : "Stop the current analysis? Progress so far will be lost.";
    if (!confirm(stopMsg)) return;
    const isCurrentRequest = requestGateRef.current.next();
    setStopping(true);
    try {
      const a = await api.cancelAnalysis(analysis.id);
      if (!isCurrentRequest()) return;
      pollRef.current?.stop();
      pollRef.current = null;
      setAnalysis((current) => composeActiveAnalysis(a, current));
    } catch (e) {
      if (!isCurrentRequest()) return;
      setError(displayError(e));
    } finally {
      if (isCurrentRequest()) setStopping(false);
    }
  }

  const running = analysis && (analysis.status === "running" || analysis.status === "pending");
  const canRerun = !running;
  const overview = analysis?.overview || null;
  const domains = analysis?.domains?.domains || [];
  const edges = analysis?.domains?.edges || [];
  const architectureInsights = useMemo(
    () => deriveArchitectureInsights(domains, edges),
    [domains, edges],
  );
  const concepts = analysis?.concepts?.concepts || [];
  const directories = analysis?.directories?.directories || [];
  const flows = analysis?.flows?.flows || [];
  const allAnalysisCardsReady = Boolean(
    overview &&
      domains.length > 0 &&
      directories.length > 0 &&
      flows.length > 0 &&
      concepts.length > 0,
  );
  const shareDeckModel = useMemo(
    () =>
      analysis && allAnalysisCardsReady
        ? buildShareDeckModel({ repoName: repo.name, locale, analysis })
        : null,
    [analysis, allAnalysisCardsReady, locale, repo.name],
  );
  const zipExportTargets: AnalysisExportTargetRef[] = [
    ...SHARE_ANALYSIS_ZIP_TARGETS.map(({ cardKey, zipKey }) => ({
      key: zipKey,
      kind: "share" as const,
      getNode: () => shareCardNodesRef.current[cardKey] || null,
    })),
    {
      key: "overview",
      kind: "detail",
      getNode: () => overviewExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].overview,
        sectionSlug: "overview",
        generatedByLabel: t("export.generated_by"),
      },
    },
    {
      key: "domains",
      kind: "detail",
      getNode: () => domainsExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].domains,
        sectionSlug: "service-domains",
        generatedByLabel: t("export.generated_by"),
      },
    },
    {
      key: "insights",
      kind: "detail",
      getNode: () => insightsExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].insights,
        sectionSlug: "architecture-key-ideas",
        generatedByLabel: t("export.generated_by"),
      },
    },
    {
      key: "directories",
      kind: "detail",
      getNode: () => directoriesExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].directories,
        sectionSlug: "directories",
        generatedByLabel: t("export.generated_by"),
      },
    },
    {
      key: "flows",
      kind: "detail",
      getNode: () => flowsExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].flows,
        sectionSlug: "data-flows",
        generatedByLabel: t("export.generated_by"),
      },
    },
    {
      key: "concepts",
      kind: "detail",
      getNode: () => conceptsExportRef.current,
      metadata: {
        repoName: repo.name,
        branch: branchKey,
        sectionTitle: SECTION_LABELS[locale].concepts,
        sectionSlug: "key-concepts",
        generatedByLabel: t("export.generated_by"),
      },
    },
  ];

  const heading = locale === "zh" ? "架构分析" : "Architecture analysis";
  const subline =
    locale === "zh" ? (
      <>
        通过 code agent 生成服务领域架构图 + 关键概念清单。
        分析当前 worktree（含未提交/未追踪的内容）；
        结束后自动 revert 分析期间<strong>新出现</strong>的变更。
        如果 agent 意外改到你已有 WIP 的文件，为避免破坏工作，
        我们不会自动 revert 那类文件（你可以 <code>git diff</code> 后手动 checkout）。
      </>
    ) : (
      <>
        Uses a code agent to generate a domain-level architecture map and
        key-concept list from the current worktree (including uncommitted
        files). Any changes the agent makes during analysis are auto-reverted
        at the end — <strong>except</strong> files you had already modified,
        which we leave alone so your WIP is safe (inspect with{" "}
        <code>git diff</code> and check out manually if needed).
      </>
    );
  const lastAnalyzedLabel = locale === "zh" ? "上次分析：" : "Last analysis:";
  const withAgentLabel = locale === "zh" ? "用" : "via";
  const dirtyWarn =
    locale === "zh" ? (
      <>
        当前工作区有未提交变更 —— 分析<strong>会</strong>包含这些内容；分析结束后只 revert 分析期间新产生的变更，你已有的 WIP 会保留。
      </>
    ) : (
      <>
        Working tree has uncommitted changes — analysis <strong>will</strong>{" "}
        include them. After analysis we only revert changes that appeared
        during analysis; your existing WIP is preserved.
      </>
    );
  const analysisFailedLabel = t("arch.status_failed");
  const dirtyFilesLabel =
    locale === "zh"
      ? "工作区未提交/未追踪的文件"
      : "Uncommitted / untracked files";
  const streamNotice =
    locale === "zh"
      ? "💬 分析过程已在右侧「代码对话」实时播报（工具调用 / 思考 / 结果）"
      : "💬 Live analysis stream (tool calls / thinking / results) is playing in the chat panel on the right";
  const overviewSubtitle =
    locale === "zh" ? "建立坐标系用；不涉细节" : "Big picture — no fine detail";
  const domainsCountLabel = locale === "zh" ? "领域" : "domains";
  const edgesCountLabel = locale === "zh" ? "依赖" : "edges";
  const domainListLabel = locale === "zh" ? "领域详情列表" : "Domain details";
  const analogyLabel = locale === "zh" ? "类比：" : "Analogy: ";
  const ifRemovedLabel =
    locale === "zh" ? "没有它会怎样：" : "If removed: ";
  const startHereLabel = locale === "zh" ? "从这里读起：" : "Start reading here: ";
  const dirHint =
    locale === "zh" ? "点左侧目录查看详情" : "Click a directory on the left for details";
  const flowsHint =
    locale === "zh"
      ? "切换上面的标签查看不同场景的数据流转"
      : "Switch tabs above to see each scenario";
  const conceptsHint =
    locale === "zh" ? "点节点查看详情" : "Click a node for details";
  const emptyState =
    locale === "zh"
      ? "还没分析过这个仓库。选一个 agent，点\"分析仓库\"开始。"
      : "This repo hasn't been analyzed yet. Pick an agent, then click \"Analyze repo\" to start.";
  const favoritesTitle = t("arch.section_favorites");
  const favoritesSubtitle =
    locale === "zh"
      ? "分支内独立 · 从对话框收藏流程图或整条回答"
      : "Per-branch · pin flow diagrams or full replies from chat";

  return (
    <div className="space-y-4">
      {shareDeckModel && (
        <ShareCardExportTargets
          model={shareDeckModel}
          register={registerShareCardTarget}
        />
      )}
      <Card>
        <CardContent className="p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 font-semibold">
                <Sparkles className="h-4 w-4 text-primary" />
                {heading}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">{subline}</p>
              {analysis && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {lastAnalyzedLabel}{formatTime(analysis.started_at)}
                  {analysis.analyzed_sha && (
                    <span className="ml-1 font-mono">
                      ({analysis.analyzed_sha.slice(0, 8)})
                    </span>
                  )}
                  {" · "}
                  {withAgentLabel} <span className="font-mono">{analysis.agent_id}</span>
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
              <div className="flex flex-col gap-2 sm:flex-row">
                <ExportAnalysisZipButton
                  targets={zipExportTargets}
                  repoName={repo.name}
                  branch={branchKey}
                  disabled={!allAnalysisCardsReady || !!running}
                />
                <Button
                  onClick={() => start()}
                  disabled={starting || !!running || !selectedAgent}
                  className="whitespace-nowrap"
                >
                  {starting || running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : analysis ? (
                    <RefreshCw className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {starting
                    ? t("arch.starting")
                    : running
                    ? t("arch.status_running")
                    : analysis
                    ? locale === "zh" ? "重新分析（全部）" : "Reanalyze (all)"
                    : t("arch.start_button")}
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
                    {stopping ? (locale === "zh" ? "停止中..." : "Stopping…") : (locale === "zh" ? "停止" : "Stop")}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {repo.is_clean === false && !running && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <p>{dirtyWarn}</p>
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <p className="whitespace-pre-wrap">{error}</p>
              {errorDirty && (
                <details className="mt-2">
                  <summary className="cursor-pointer">{dirtyFilesLabel}</summary>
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
              <p className="font-medium">{analysisFailedLabel}</p>
              <p className="mt-1">{analysis.error}</p>
            </div>
          )}

          {running && (
            <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-2 text-xs text-primary">
              {streamNotice}
            </div>
          )}
        </CardContent>
      </Card>

      {overview && (
        <div ref={overviewExportRef}>
          <Card>
            <CardContent className="p-5">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">{SECTION_LABELS[locale].overview}</h3>
                <span className="text-xs text-muted-foreground">
                  {overviewSubtitle}
                </span>
                <SectionActions
                  section="overview"
                  locale={locale}
                  disabled={!!running || !selectedAgent}
                  onRegen={() => start(["overview"])}
                  onAIEdit={() => askAIEdit("overview", overview, locale, onAskChat)}
                  exportButton={
                    <ExportCardButton
                      targetRef={overviewExportRef}
                      repoName={repo.name}
                      branch={branchKey}
                      sectionTitle={SECTION_LABELS[locale].overview}
                      sectionSlug="overview"
                    />
                  }
                />
              </div>
              <OverviewCard overview={overview} />
            </CardContent>
          </Card>
        </div>
      )}

      {domains.length > 0 && (
        <div ref={domainsExportRef}>
          <Card>
            <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Boxes className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">{SECTION_LABELS[locale].domains}</h3>
              <Badge variant="outline">
                {domains.length} {domainsCountLabel}
              </Badge>
              <Badge variant="outline">
                {edges.length} {edgesCountLabel}
              </Badge>
              <SectionActions
                section="domains"
                locale={locale}
                disabled={!!running || !selectedAgent}
                onRegen={() => start(["domains"])}
                onAIEdit={() =>
                  askAIEdit("domains", { domains, edges }, locale, onAskChat)
                }
                exportButton={
                  <ExportCardButton
                    targetRef={domainsExportRef}
                    repoName={repo.name}
                    branch={branchKey}
                    sectionTitle={SECTION_LABELS[locale].domains}
                    sectionSlug="service-domains"
                  />
                }
              />
            </div>
            <div className="overflow-hidden rounded-md border border-border">
              <DomainFlow domains={domains} edges={edges} />
            </div>
            <details data-export-ignore className="mt-3 text-xs">
              <summary className="cursor-pointer text-muted-foreground">
                {domainListLabel}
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
                    {d.analogy && (
                      <p className="mt-1 rounded border border-primary/20 bg-primary/5 px-2 py-1 text-[11px]">
                        <span className="mr-1 font-semibold text-primary">{analogyLabel}</span>
                        {d.analogy}
                      </p>
                    )}
                    {d.if_removed && (
                      <p className="mt-1 rounded border border-amber-200 bg-amber-50/70 px-2 py-1 text-[11px]">
                        <span className="mr-1 font-semibold text-amber-700">{ifRemovedLabel}</span>
                        {d.if_removed}
                      </p>
                    )}
                    {d.entry_point && (
                      <p className="mt-1 text-[11px]">
                        <span className="mr-1 font-semibold">{startHereLabel}</span>
                        <code className="rounded bg-muted px-1 font-mono">{d.entry_point}</code>
                      </p>
                    )}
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
        </div>
      )}

      {domains.length > 0 && (
        <div ref={insightsExportRef}>
          <Card>
            <CardContent className="p-5">
              <div className="mb-3 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">
                  {SECTION_LABELS[locale].insights}
                </h3>
                <div data-export-ignore className="ml-auto">
                  <ExportCardButton
                    targetRef={insightsExportRef}
                    repoName={repo.name}
                    branch={branchKey}
                    sectionTitle={SECTION_LABELS[locale].insights}
                    sectionSlug="architecture-key-ideas"
                  />
                </div>
              </div>
              <ArchitectureInsightsCard
                insights={architectureInsights}
                locale={locale}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {directories.length > 0 && (
        <div ref={directoriesExportRef}>
          <Card>
            <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">{SECTION_LABELS[locale].directories}</h3>
              <Badge variant="outline">{directories.length}</Badge>
              <span className="text-xs text-muted-foreground">{dirHint}</span>
              <SectionActions
                section="directories"
                locale={locale}
                disabled={!!running || !selectedAgent}
                onRegen={() => start(["directories"])}
                onAIEdit={() =>
                  askAIEdit("directories", { directories }, locale, onAskChat)
                }
                exportButton={
                  <ExportCardButton
                    targetRef={directoriesExportRef}
                    repoName={repo.name}
                    branch={branchKey}
                    sectionTitle={SECTION_LABELS[locale].directories}
                    sectionSlug="directories"
                  />
                }
              />
            </div>
            <DirectoryExplorer
              dirs={directories}
              onAsk={onAskChat}
              repoId={repo.id}
              branch={branchKey}
              agentId={selectedAgent}
            />
            </CardContent>
          </Card>
        </div>
      )}

      {flows.length > 0 && (
        <div ref={flowsExportRef}>
          <Card>
            <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Waves className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">{SECTION_LABELS[locale].flows}</h3>
              <Badge variant="outline">{flows.length}</Badge>
              <span className="text-xs text-muted-foreground">{flowsHint}</span>
              <SectionActions
                section="flows"
                locale={locale}
                disabled={!!running || !selectedAgent}
                onRegen={() => start(["flows"])}
                onAIEdit={() => askAIEdit("flows", { flows }, locale, onAskChat)}
                exportButton={
                  <ExportCardButton
                    targetRef={flowsExportRef}
                    repoName={repo.name}
                    branch={branchKey}
                    sectionTitle={SECTION_LABELS[locale].flows}
                    sectionSlug="data-flows"
                  />
                }
              />
            </div>
            <DataFlowExplorer flows={flows} />
            </CardContent>
          </Card>
        </div>
      )}

      {concepts.length > 0 && (
        <div ref={conceptsExportRef}>
          <Card>
            <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <FileCode className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">{SECTION_LABELS[locale].concepts}</h3>
              <Badge variant="outline">{concepts.length}</Badge>
              <span className="text-xs text-muted-foreground">{conceptsHint}</span>
              <SectionActions
                section="concepts"
                locale={locale}
                disabled={!!running || !selectedAgent}
                onRegen={() => start(["concepts"])}
                onAIEdit={() =>
                  askAIEdit("concepts", { concepts }, locale, onAskChat)
                }
                exportButton={
                  <ExportCardButton
                    targetRef={conceptsExportRef}
                    repoName={repo.name}
                    branch={branchKey}
                    sectionTitle={SECTION_LABELS[locale].concepts}
                    sectionSlug="key-concepts"
                  />
                }
              />
            </div>
            <ConceptGraph
              concepts={concepts}
              repoId={repo.id}
              branch={branchKey}
              agentId={selectedAgent}
            />
            </CardContent>
          </Card>
        </div>
      )}

      {!analysis && !starting && (
        <Card>
          <CardContent className="p-8 text-center">
            <Sparkles className="mx-auto mb-3 h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">{emptyState}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" />
            <h3 className="font-semibold">{favoritesTitle}</h3>
            <span className="text-xs text-muted-foreground">
              {favoritesSubtitle}
            </span>
          </div>
          <FlowFavoritesCard
            repoId={repo.id}
            repoName={repo.name}
            branch={branchKey}
            refreshKey={favoritesRefreshKey}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function SectionRegenButton({
  section,
  locale,
  disabled,
  onClick,
}: {
  section: string;
  locale: Locale;
  disabled?: boolean;
  onClick: () => void;
}) {
  const label = SECTION_LABELS[locale][section] || section;
  const title =
    locale === "zh"
      ? `只重新生成"${label}"（不动其他区块，省 token 和时间）`
      : `Regenerate only "${label}" (skips other sections; saves tokens and time)`;
  const btn = locale === "zh" ? "仅重新生成" : "Regen only";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
    >
      <RefreshCw className="h-3 w-3" />
      {btn}
    </button>
  );
}

function SectionActions({
  section,
  locale,
  disabled,
  onRegen,
  onAIEdit,
  exportButton,
}: {
  section: string;
  locale: Locale;
  disabled?: boolean;
  onRegen: () => void;
  onAIEdit: () => void;
  exportButton?: ReactNode;
}) {
  const label = SECTION_LABELS[locale][section] || section;
  const title =
    locale === "zh"
      ? `把"${label}"发到对话框，用大白话描述你想改的地方，AI 会给出补丁供你审核`
      : `Send "${label}" to chat, describe the change in plain English, and the AI will propose a patch for you to review`;
  const btn = locale === "zh" ? "让 AI 帮我改" : "Ask AI to edit";
  return (
    <div data-export-ignore className="ml-auto flex items-center gap-1">
      {exportButton}
      <button
        onClick={onAIEdit}
        title={title}
        className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-0.5 text-[11px] text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <MessageCircle className="h-3 w-3" />
        {btn}
      </button>
      <SectionRegenButton
        section={section}
        locale={locale}
        disabled={disabled}
        onClick={onRegen}
      />
    </div>
  );
}

function askAIEdit(
  section: string,
  currentValue: unknown,
  locale: Locale,
  onAsk?: (q: string, caretHint?: string) => void
) {
  if (!onAsk) return;
  const label = SECTION_LABELS[locale][section] || section;
  const bodyJson = JSON.stringify(currentValue ?? {}, null, 2);
  if (locale === "zh") {
    const CARET_HINT = "我想：";
    const text =
      `请帮我修改「${label}」这一块。当前内容如下：\n\n` +
      "```json\n" +
      bodyJson +
      "\n```\n\n" +
      CARET_HINT +
      "（在此描述改动意图，例如：加一个 X 概念 / 把 Y 的描述改成 Z / 删掉 W）\n\n" +
      "请给出一段 `<EDIT>{...}</EDIT>` 供我审核。";
    onAsk(text, CARET_HINT);
  } else {
    const CARET_HINT = "I want to: ";
    const text =
      `Please help me edit the "${label}" section. Current content:\n\n` +
      "```json\n" +
      bodyJson +
      "\n```\n\n" +
      CARET_HINT +
      "(describe the change — e.g. add a concept X / rephrase Y's purpose / remove W)\n\n" +
      "Return an `<EDIT>{...}</EDIT>` block for me to review.";
    onAsk(text, CARET_HINT);
  }
}
