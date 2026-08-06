"use client";
import { useEffect, useRef, useState } from "react";
import {
  AgentInfo,
  AgentSession,
  api,
  ApiError,
  RepoSummary,
  displayError,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatTime } from "@/lib/utils";
import { Bot, Check, X, Square } from "lucide-react";

type StreamEvent = {
  type: string;
  content?: string;
  tool?: string;
  input?: any;
  output?: string;
  is_error?: boolean;
  file?: string;
  patch?: string;
  status?: string;
  message?: string;
};

export function AgentPanel({
  repo,
  onCommitted,
}: {
  repo: RepoSummary;
  onCommitted: () => void;
}) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [task, setTask] = useState("");
  const [session, setSession] = useState<AgentSession | null>(null);
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const streamRef = useRef<EventSource | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api.listAgents().then((list) => {
      setAgents(list);
      if (list[0]) setSelectedAgent(list[0].id);
    });
  }, []);

  useEffect(() => {
    return () => streamRef.current?.close();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [events.length]);

  function subscribe(sid: string) {
    streamRef.current?.close();
    const es = new EventSource(api.streamUrl(sid));
    streamRef.current = es;

    const handler = (e: MessageEvent) => {
      try {
        const ev = JSON.parse(e.data);
        setEvents((prev) => [...prev, ev]);
      } catch {}
    };
    ["text", "tool_use", "tool_result", "diff", "error", "finish", "message"].forEach(
      (t) => es.addEventListener(t, handler as any)
    );
    es.addEventListener("done", () => {
      es.close();
      // Refresh session to pick up final status
      api.getSession(sid).then(setSession).catch(() => {});
    });
    es.onerror = () => {
      // Let the browser retry; if server closed, we already got 'done'.
    };
  }

  async function start() {
    setError(null);
    setEvents([]);
    setBusy(true);
    try {
      if (repo.is_clean === false) {
        setError("工作区不干净，请先 commit 或 stash 你的变更");
        return;
      }
      const s = await api.startSession(repo.id, selectedAgent, task.trim());
      setSession(s);
      setCommitMsg(task.trim().split("\n")[0].slice(0, 72));
      subscribe(s.id);
    } catch (e) {
      if (e instanceof ApiError) {
        setError(typeof e.detail === "string" ? e.detail : JSON.stringify(e.detail));
      } else {
        setError(String(e));
      }
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!session) return;
    await api.cancelSession(session.id);
    const s = await api.getSession(session.id);
    setSession(s);
  }

  async function accept() {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.acceptSession(session.id, commitMsg.trim() || "agent changes");
      setEvents((prev) => [
        ...prev,
        {
          type: "text",
          content: `✓ 已 commit：${r.final_sha.slice(0, 8)}，${r.changed_files.length} 个文件`,
        },
      ]);
      setSession(null);
      setEvents([]);
      setTask("");
      onCommitted();
    } catch (e) {
      setError(displayError(e));
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!session) return;
    if (!confirm("确定丢弃 agent 的所有变更？这会执行 git checkout . && git clean -fd，未追踪的新文件也会被删除。")) return;
    setBusy(true);
    setError(null);
    try {
      await api.discardSession(session.id);
      setSession(null);
      setEvents([]);
    } catch (e) {
      setError(displayError(e));
    } finally {
      setBusy(false);
    }
  }

  const running = session?.status === "running";
  const canReview =
    session && ["succeeded", "failed", "cancelled"].includes(session.status);

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">Agent 面板</h3>
          {session && (
            <Badge
              variant={
                session.status === "running"
                  ? "warning"
                  : session.status === "succeeded"
                  ? "success"
                  : "outline"
              }
            >
              {session.status}
            </Badge>
          )}
        </div>

        {!session && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Agent
              </label>
              <div className="flex flex-wrap gap-2">
                {agents.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setSelectedAgent(a.id)}
                    className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                      selectedAgent === a.id
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    {a.display_name}
                    <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                      {a.command}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                任务描述
              </label>
              <Textarea
                placeholder="例如：在 store/db.py 中增加一个 modules 表"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                rows={4}
              />
            </div>

            {repo.is_clean === false && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                ⚠️ 当前工作区有未提交/未追踪变更。请先 commit 或 stash 后再启动 agent。
              </div>
            )}

            <Button onClick={start} disabled={busy || !task.trim() || !selectedAgent}>
              {busy ? "启动中..." : "运行 Agent"}
            </Button>
          </>
        )}

        {session && (
          <>
            <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
              <p>
                <span className="font-medium">Task: </span>
                {session.task}
              </p>
              <p className="mt-1 text-muted-foreground">
                Agent: <span className="font-mono">{session.agent_id}</span>
                {" · "}
                base: <span className="font-mono">{session.base_sha.slice(0, 8)}</span>
                {" · "}
                {formatTime(session.started_at)}
              </p>
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto rounded-md border border-border bg-slate-950 p-3 text-xs">
              {events.length === 0 && (
                <p className="text-slate-500">等待 agent 输出...</p>
              )}
              {events.map((ev, i) => (
                <EventLine key={i} ev={ev} />
              ))}
              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                {error}
              </div>
            )}

            {running ? (
              <Button variant="destructive" size="sm" onClick={cancel}>
                <Square className="h-3.5 w-3.5" /> 取消
              </Button>
            ) : canReview ? (
              <div className="space-y-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Commit message
                  </label>
                  <Input
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                    placeholder="commit 描述"
                  />
                </div>
                <div className="flex gap-2">
                  <Button onClick={accept} disabled={busy}>
                    <Check className="h-4 w-4" /> Accept (commit)
                  </Button>
                  <Button variant="destructive" onClick={discard} disabled={busy}>
                    <X className="h-4 w-4" /> Discard
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function EventLine({ ev }: { ev: StreamEvent }) {
  const t = ev.type;
  if (t === "text") {
    return <div className="whitespace-pre-wrap text-slate-100">{ev.content}</div>;
  }
  if (t === "tool_use") {
    return (
      <div className="text-cyan-300">
        <span className="text-slate-500">→ tool:</span> {ev.tool}
        {ev.input && Object.keys(ev.input).length > 0 && (
          <span className="ml-2 text-slate-400">
            {JSON.stringify(ev.input).slice(0, 120)}
          </span>
        )}
      </div>
    );
  }
  if (t === "tool_result") {
    return (
      <div className={ev.is_error ? "text-red-300" : "text-emerald-300"}>
        <span className="text-slate-500">← result:</span>{" "}
        {(ev.output || "").slice(0, 300)}
      </div>
    );
  }
  if (t === "finish") {
    return (
      <div className={ev.status === "ok" ? "text-emerald-400" : "text-red-400"}>
        ● finished ({ev.status}){ev.message ? `: ${ev.message}` : ""}
      </div>
    );
  }
  if (t === "error") {
    return <div className="text-red-300">✗ {ev.message}</div>;
  }
  return <div className="text-slate-400">{JSON.stringify(ev)}</div>;
}
