"use client";
import { useEffect, useRef, useState } from "react";
import { api, DeepDive, displayError } from "@/lib/api";
import { MarkdownBlock } from "@/components/markdown-block";
import { useT } from "@/lib/i18n";
import { FlaskConical, Loader2, RefreshCw, AlertTriangle } from "lucide-react";

/** Reusable "🔬 深度分析" section that lazily fetches (or triggers a new) agent
 *  deep-dive for a specific entity (concept/directory/domain/flow/file).
 *  Cached results are shown instantly; missing cache triggers a small agent
 *  run when the user clicks the button.
 */
export function DeepDiveSection({
  repoId,
  branch,
  agentId,
  kind,
  entityRef,
  context,
}: {
  repoId: string;
  branch: string;
  /** currently selected agent id (from ArchitecturePanel state, passed down) */
  agentId: string;
  kind: "domain" | "concept" | "directory" | "flow" | "file" | string;
  /** identifier of the entity within its kind (e.g. concept name, directory path).
   *  Named `entityRef` (not `ref`) because `ref` is a reserved React prop. */
  entityRef: string;
  /** brief context (purpose/name) so the agent doesn't have to re-derive it. */
  context: string;
}) {
  const { locale } = useT();
  const [deepDive, setDeepDive] = useState<DeepDive | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    // Load cache when key changes
    setDeepDive(null);
    setError(null);
    if (!branch || !entityRef) return;
    api
      .getDeepDive(repoId, branch, kind, entityRef)
      .then((d) => {
        if (d) setDeepDive(d);
      })
      .catch(() => {});
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [repoId, branch, kind, entityRef]);

  function startPolling(id: string) {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const d = await api.getDeepDiveById(id);
        setDeepDive(d);
        if (d.status !== "running") {
          if (pollRef.current) window.clearInterval(pollRef.current);
        }
      } catch {}
    }, 1500);
  }

  async function trigger() {
    if (!agentId) {
      setError(
        locale === "zh"
          ? "请先在架构面板选择一个 agent"
          : "Please pick an agent in the architecture panel first"
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const d = await api.startDeepDive(repoId, {
        agent_id: agentId,
        branch,
        kind,
        ref: entityRef,
        context,
      });
      setDeepDive(d);
      startPolling(d.id);
    } catch (e) {
      setError(displayError(e));
    } finally {
      setLoading(false);
    }
  }

  const running = deepDive?.status === "running";
  const detail = deepDive?.status === "succeeded" ? deepDive.detail : null;
  const failed = deepDive?.status === "failed";

  const L =
    locale === "zh"
      ? {
          title: "深度解读",
          cached: "（已缓存）",
          starting: "启动中",
          running: "分析中…",
          reanalyze: "重新分析",
          analyze: "深度分析",
          agent_working: (
            <>
              Agent 正在深挖 {kind}=<code className="font-mono">{entityRef}</code>
              ，详细过程可在右侧对话框看…
            </>
          ),
          walkthrough: "代码走读",
          gotchas: "陷阱 / 反直觉",
        }
      : {
          title: "Deep dive",
          cached: "(cached)",
          starting: "Starting",
          running: "Analyzing…",
          reanalyze: "Regenerate",
          analyze: "Deep dive",
          agent_working: (
            <>
              Agent is digging into {kind}=<code className="font-mono">{entityRef}</code>
              . Watch the live stream in the chat panel on the right…
            </>
          ),
          walkthrough: "Code walkthrough",
          gotchas: "Gotchas & pitfalls",
        };

  return (
    <div className="mt-2 space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <FlaskConical className="h-3 w-3" />
          {L.title}
          {detail && <span className="text-[10px] text-muted-foreground/70">{L.cached}</span>}
        </div>
        <button
          onClick={trigger}
          disabled={loading || running || !agentId}
          className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading || running ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : detail ? (
            <RefreshCw className="h-3 w-3" />
          ) : (
            <FlaskConical className="h-3 w-3" />
          )}
          {loading
            ? L.starting
            : running
            ? L.running
            : detail
            ? L.reanalyze
            : L.analyze}
        </button>
      </div>

      {error && (
        <p className="rounded border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
          {error}
        </p>
      )}
      {failed && deepDive?.error && (
        <p className="rounded border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
          {deepDive.error}
        </p>
      )}
      {running && !detail && (
        <p className="text-[11px] text-muted-foreground">{L.agent_working}</p>
      )}

      {detail && (
        <div className="space-y-3 pt-1">
          {detail.deep_purpose && (
            <div className="text-xs leading-relaxed">
              <MarkdownBlock text={detail.deep_purpose} />
            </div>
          )}
          {detail.code_walkthrough && detail.code_walkthrough.length > 0 && (
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {L.walkthrough}
              </p>
              <div className="space-y-2">
                {detail.code_walkthrough.map((w, i) => (
                  <div
                    key={i}
                    className="rounded border border-border bg-background p-2"
                  >
                    <p className="font-mono text-[10px] text-primary">{w.file}</p>
                    <pre className="my-1 overflow-x-auto rounded bg-slate-900 p-2 text-[10px] leading-relaxed text-slate-100">
                      {w.snippet}
                    </pre>
                    <p className="text-[11px] leading-relaxed">{w.commentary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {detail.gotchas && detail.gotchas.length > 0 && (
            <div>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <AlertTriangle className="h-3 w-3" /> {L.gotchas}
              </p>
              <ul className="space-y-1">
                {detail.gotchas.map((g, i) => (
                  <li
                    key={i}
                    className="rounded border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-900"
                  >
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
