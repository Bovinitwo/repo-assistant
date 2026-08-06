"use client";
import * as React from "react";
import { useEffect, useRef, useState, createContext, useContext } from "react";
import {
  AgentInfo,
  api,
  ApiError,
  displayError,
  RepoSummary,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MessageCircle,
  Send,
  Trash2,
  User,
  Bot,
  Loader2,
  ChevronDown,
  ChevronUp,
  Star,
} from "lucide-react";
import { MarkdownBlock } from "@/components/markdown-block";
import { ExpandableFlow } from "@/components/expandable-flow";
import type { DataFlow } from "@/lib/api";

/** Context so nested FlowBlock renderings can trigger "save to favorites"
 *  without prop-drilling through TextSegment / MessageBubble. */
const FavoriteContext = createContext<{
  save: (flow: DataFlow) => Promise<void>;
} | null>(null);

type Role = "user" | "assistant";

type Segment =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: string; input?: any };

interface Msg {
  role: Role;
  segments: Segment[];
  done?: boolean;
  error?: string;
  sessionId?: string;
}

export function ChatPanel({
  repo,
  collapsed,
  onToggle,
  prefill,
  externalSession,
  onFavoriteAdded,
}: {
  repo: RepoSummary;
  collapsed?: boolean;
  onToggle?: () => void;
  /** When set (and its seq changes), fill the input with this text. */
  prefill?: { text: string; seq: number } | null;
  /** When set (and its seq changes), inject a synthetic user+assistant pair
   *  and subscribe the assistant to an already-running agent session
   *  (e.g. an in-flight analysis run). */
  externalSession?: {
    sessionId: string;
    label: string;
    seq: number;
  } | null;
  /** Called after a chat FLOW diagram is saved to favorites, so the
   *  architecture panel can refresh its favorites list. */
  onFavoriteAdded?: () => void;
}) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamRef = useRef<EventSource | null>(null);
  const lastPrefillSeq = useRef<number>(0);
  const lastExtSeq = useRef<number>(0);
  /** true when user is scrolled to (or very close to) the bottom of messages.
   *  Starts as true (initial state = at bottom, no content yet). Flips to
   *  false when the user manually scrolls up so we stop yanking them back. */
  const [stickToBottom, setStickToBottom] = useState(true);

  useEffect(() => {
    api.listAgents().then((list) => {
      setAgents(list);
      if (list[0]) setSelectedAgent((cur) => cur || list[0].id);
    });
    // Load persisted chat history for this repo (survives page refresh)
    api.getChatMessages(repo.id).then(({ messages: stored }) => {
      const hydrated: Msg[] = stored.map((m) => {
        if (m.role === "user") {
          return {
            role: "user",
            segments: [{ kind: "text", text: m.content || "" }],
            done: true,
          };
        }
        const status = m.session_status;
        const isRunning = status === "running" || status === "pending";
        return {
          role: "assistant",
          segments: (m.segments || []) as any,
          done: !isRunning,
          sessionId: m.session_id,
        };
      });
      setMessages(hydrated);
      // If the last assistant message is still running, resume its SSE stream
      const last = hydrated[hydrated.length - 1];
      const lastRaw = stored[stored.length - 1];
      if (
        last &&
        last.role === "assistant" &&
        !last.done &&
        last.sessionId
      ) {
        setSending(true);
        subscribeStream(last.sessionId, lastRaw?.last_seq || 0);
      }
    });
    return () => streamRef.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.id]);

  useEffect(() => {
    // Only auto-scroll to bottom when the user hasn't manually scrolled up.
    // Directly manipulate scrollTop of the messages container — do NOT use
    // element.scrollIntoView(), which can bubble up and scroll ancestor
    // containers (including the window), causing the main content on the
    // left side of the page to jump while chat streams on the right.
    if (!stickToBottom) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, stickToBottom]);

  function onMessagesScroll() {
    const el = scrollRef.current;
    if (!el) return;
    // Consider "at bottom" within a 40px tolerance so tiny scroll drift or
    // rounding doesn't disengage stick mode.
    const nearBottom =
      el.scrollHeight - (el.scrollTop + el.clientHeight) < 40;
    if (nearBottom !== stickToBottom) setStickToBottom(nearBottom);
  }

  function jumpToBottom() {
    setStickToBottom(true);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }

  // React to prefill from parent (e.g. "深入了解这个目录" button)
  useEffect(() => {
    if (!prefill) return;
    if (prefill.seq === lastPrefillSeq.current) return;
    lastPrefillSeq.current = prefill.seq;
    setInput(prefill.text);
    // Focus the textarea so user can review/edit then hit Enter
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(
        prefill.text.length,
        prefill.text.length
      );
    }, 50);
  }, [prefill]);

  // React to an external session (e.g. analysis run) — subscribe to its stream
  // as if the user had just asked a question.
  useEffect(() => {
    if (!externalSession) return;
    if (externalSession.seq === lastExtSeq.current) return;
    lastExtSeq.current = externalSession.seq;

    const userMsg: Msg = {
      role: "user",
      segments: [{ kind: "text", text: externalSession.label }],
      done: true,
    };
    const assistantMsg: Msg = { role: "assistant", segments: [] };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setSending(true);
    subscribeStream(externalSession.sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSession]);

  function updateLastAssistant(mut: (m: Msg) => Msg) {
    setMessages((prev) => {
      const idx = prev.length - 1;
      if (idx < 0 || prev[idx].role !== "assistant") return prev;
      const next = [...prev];
      next[idx] = mut({ ...prev[idx], segments: [...prev[idx].segments] });
      return next;
    });
  }

  function appendText(chunk: string) {
    updateLastAssistant((m) => {
      const segs = m.segments;
      const last = segs[segs.length - 1];
      if (last && last.kind === "text") {
        segs[segs.length - 1] = { kind: "text", text: last.text + chunk };
      } else {
        segs.push({ kind: "text", text: chunk });
      }
      return { ...m, segments: segs };
    });
  }

  function appendTool(tool: string, input?: any) {
    updateLastAssistant((m) => ({
      ...m,
      segments: [...m.segments, { kind: "tool", tool, input }],
    }));
  }

  function subscribeStream(sessionId: string, sinceSeq?: number) {
    streamRef.current?.close();
    const es = new EventSource(api.streamUrl(sessionId, sinceSeq));
    streamRef.current = es;

    const onText = (e: MessageEvent) => {
      try {
        const ev = JSON.parse(e.data);
        if (typeof ev.content === "string" && ev.content) appendText(ev.content);
      } catch {}
    };
    const onTool = (e: MessageEvent) => {
      try {
        const ev = JSON.parse(e.data);
        if (typeof ev.tool === "string" && ev.tool) appendTool(ev.tool, ev.input);
      } catch {}
    };
    const onError = (e: MessageEvent) => {
      try {
        const ev = JSON.parse(e.data);
        updateLastAssistant((m) => ({ ...m, error: ev.message || "error" }));
      } catch {}
    };
    const onFinish = () => {
      updateLastAssistant((m) => ({ ...m, done: true }));
    };

    es.addEventListener("text", onText as any);
    es.addEventListener("message", onText as any);
    es.addEventListener("tool_use", onTool as any);
    es.addEventListener("error", onError as any);
    es.addEventListener("finish", onFinish as any);
    es.addEventListener("done", () => {
      onFinish();
      es.close();
      setSending(false);
    });
  }

  const [attachments, setAttachments] = useState<
    { file: File; url: string }[]
  >([]);

  function addImageFiles(files: File[]) {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) return;
    setAttachments((prev) => [
      ...prev,
      ...imgs.map((f) => ({ file: f, url: URL.createObjectURL(f) })),
    ]);
  }

  function removeAttachment(idx: number) {
    setAttachments((prev) => {
      const next = [...prev];
      const [removed] = next.splice(idx, 1);
      if (removed) URL.revokeObjectURL(removed.url);
      return next;
    });
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (imageFiles.length === 0) return;
    e.preventDefault();
    addImageFiles(imageFiles);
  }

  function onDrop(e: React.DragEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length === 0) return;
    e.preventDefault();
    addImageFiles(files);
  }

  async function send() {
    const text = input.trim();
    if ((!text && attachments.length === 0) || sending || !selectedAgent) return;

    const history = messages
      .map((m) => ({
        role: m.role,
        content: m.segments
          .filter((s): s is Extract<Segment, { kind: "text" }> => s.kind === "text")
          .map((s) => s.text)
          .join(""),
      }))
      .filter((m) => m.content.trim());

    // Show attachment count in the user bubble
    const bubbleText = attachments.length > 0
      ? `${text || "(附图)"}\n📎 附图 ${attachments.length} 张`
      : text;
    const userMsg: Msg = {
      role: "user",
      segments: [{ kind: "text", text: bubbleText }],
      done: true,
    };
    const assistantMsg: Msg = { role: "assistant", segments: [] };
    setMessages([...messages, userMsg, assistantMsg]);
    setInput("");
    const filesToSend = attachments.map((a) => a.file);
    // Revoke previews and clear attachments state after we've captured files
    attachments.forEach((a) => URL.revokeObjectURL(a.url));
    setAttachments([]);
    setSending(true);

    try {
      const r = await api.chatTurn(
        repo.id,
        selectedAgent,
        text || "(见附图)",
        history,
        filesToSend
      );
      subscribeStream(r.session_id);
    } catch (e) {
      const msg = displayError(e);
      updateLastAssistant((m) => ({ ...m, error: msg, done: true }));
      setSending(false);
    }
  }

  function clearChat() {
    if (!confirm("清空对话历史（不影响已完成的分析结果）？")) return;
    streamRef.current?.close();
    api.clearChatMessages(repo.id).catch(() => {});
    setMessages([]);
    setInput("");
    setSending(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  if (collapsed) {
    return (
      <button
        onClick={onToggle}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg transition-transform hover:scale-105"
        aria-label="打开对话"
      >
        <MessageCircle className="h-6 w-6" />
      </button>
    );
  }

  const branchKey = repo.current_branch || repo.default_branch || "";
  async function saveFavorite(flow: DataFlow) {
    if (!branchKey) throw new Error("当前没有可识别的分支，无法收藏");
    await api.createFavorite(repo.id, {
      branch: branchKey,
      name: flow.name || "未命名流程图",
      flow,
    });
    onFavoriteAdded?.();
  }

  return (
    <FavoriteContext.Provider value={{ save: saveFavorite }}>
    <aside
      // `contain: layout paint style` isolates the chat panel from the rest
      // of the page — DOM changes here (streaming tokens, message re-renders)
      // won't cause reflow that could nudge the main content's scroll.
      // `overflowAnchor: none` on top of that disables the browser's
      // scroll-anchoring behavior for this subtree.
      style={{ contain: "layout paint style", overflowAnchor: "none" } as React.CSSProperties}
      className="flex h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm"
    >
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">代码对话</h3>
          {sending && (
            <Badge variant="warning" className="text-[10px]">
              思考中
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              title="清空对话"
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onToggle && (
            <button
              onClick={onToggle}
              title="折叠"
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      <div className="border-b border-border px-4 py-2">
        <div className="flex flex-wrap gap-1">
          {agents.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelectedAgent(a.id)}
              disabled={sending}
              className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                selectedAgent === a.id
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted"
              } ${sending ? "cursor-not-allowed opacity-50" : ""}`}
            >
              {a.display_name}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden" style={{ overflowAnchor: "none" }}>
        <div
          ref={scrollRef}
          onScroll={onMessagesScroll}
          className="h-full space-y-3 overflow-y-auto px-4 py-3"
          style={{ overflowAnchor: "none" }}
        >
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-muted-foreground">
              <MessageCircle className="h-8 w-8 opacity-40" />
              <p>问 agent 关于这个代码库的任何问题</p>
              <p className="text-[10px]">
                比如：<code>SessionState 是干什么的？</code>
              </p>
              <p className="text-[10px]">
                或：<code>agent 事件流是怎么被解析的？</code>
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <MessageBubble key={i} m={m} />
          ))}
          <div ref={bottomRef} />
        </div>
        {!stickToBottom && messages.length > 0 && (
          <button
            onClick={jumpToBottom}
            className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-background/95 px-3 py-1 text-[11px] text-muted-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-muted hover:text-foreground"
          >
            ↓ 回到底部
          </button>
        )}
      </div>

      <footer className="border-t border-border px-3 py-3">
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((a, i) => (
              <div
                key={i}
                className="group relative overflow-hidden rounded-md border border-border"
              >
                <img
                  src={a.url}
                  alt={a.file.name}
                  className="h-14 w-14 object-cover"
                />
                <button
                  onClick={() => removeAttachment(i)}
                  className="absolute right-0 top-0 flex h-4 w-4 items-center justify-center rounded-bl-md bg-black/60 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100"
                  title="移除"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            rows={2}
            placeholder="Enter 发送 · Shift+Enter 换行 · 粘贴/拖拽上传图片"
            className="flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={sending}
          />
          <Button
            size="icon"
            onClick={send}
            disabled={sending || (!input.trim() && attachments.length === 0)}
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </footer>
    </aside>
    </FavoriteContext.Provider>
  );
}

function MessageBubble({ m }: { m: Msg }) {
  const isUser = m.role === "user";
  const hasContent = m.segments.length > 0;
  return (
    <div className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div
        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[11px] ${
          isUser
            ? "bg-primary text-white"
            : "border border-border bg-muted text-muted-foreground"
        }`}
      >
        {isUser ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
      </div>
      <div
        className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-xs ${
          isUser
            ? "bg-primary/10 text-foreground"
            : "border border-border bg-background"
        }`}
      >
        {!hasContent && m.role === "assistant" && !m.done && (
          <span className="text-muted-foreground">…</span>
        )}
        <div className="space-y-1.5">
          {m.segments.map((seg, i) =>
            seg.kind === "text" ? (
              <TextSegment key={i} text={seg.text} />
            ) : (
              <ToolChip key={i} tool={seg.tool} input={seg.input} />
            )
          )}
        </div>
        {m.error && (
          <div className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] text-red-700">
            {m.error}
          </div>
        )}
      </div>
    </div>
  );
}

/** Render a text chunk with two structured blocks recognized:
 *  - `<ANALYSIS>...</ANALYSIS>` → collapsed pill (analyzer output, too noisy)
 *  - `<FLOW>{...}</FLOW>`      → rendered inline as a React Flow diagram
 *  Everything outside those tags is rendered as GFM Markdown (code, tables,
 *  lists, etc.) via MarkdownBlock. */
function TextSegment({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  const re = /<(ANALYSIS|FLOW)>([\s\S]*?)(<\/\1>|$)/g;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > cursor) {
      parts.push(
        <MarkdownBlock key={`t-${idx}`} text={text.slice(cursor, m.index)} />
      );
    }
    const tag = m[1];
    const inner = m[2];
    const closed = m[3].startsWith("</");

    if (tag === "ANALYSIS") {
      parts.push(
        <span
          key={`a-${idx}`}
          className="mx-1 my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
        >
          📦 分析结果 JSON {closed ? "已生成" : "生成中"}
        </span>
      );
    } else {
      parts.push(<FlowBlock key={`f-${idx}`} inner={inner} closed={closed} />);
    }
    cursor = m.index + m[0].length;
    idx++;
  }
  if (cursor < text.length) {
    parts.push(<MarkdownBlock key="t-tail" text={text.slice(cursor)} />);
  }
  return <div>{parts}</div>;
}

function FlowBlock({ inner, closed }: { inner: string; closed: boolean }) {
  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        📊 流程图生成中…
      </span>
    );
  }
  let flow: DataFlow | null = null;
  try {
    const parsed = JSON.parse(inner.trim());
    if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
      flow = {
        id: parsed.id || "chat-flow",
        name: parsed.name || "流程图",
        purpose: parsed.purpose || "",
        nodes: parsed.nodes,
        edges: parsed.edges,
      };
    }
  } catch {
    /* fall through to fallback */
  }

  if (!flow) {
    return (
      <div className="my-2 rounded-md border border-red-200 bg-red-50 p-2 text-[10px] text-red-800">
        <p className="mb-1 font-semibold">流程图 JSON 解析失败</p>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono">
          {inner.slice(0, 500)}
          {inner.length > 500 ? "…" : ""}
        </pre>
      </div>
    );
  }

  return (
    <div className="my-2 rounded-md border border-border bg-muted/20 p-2.5">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-xs">
          <span className="font-semibold">📊 {flow.name}</span>
          {flow.purpose && (
            <span className="ml-1 text-muted-foreground">— {flow.purpose}</span>
          )}
        </p>
        <FavoriteFlowButton flow={flow} />
      </div>
      <ExpandableFlow flow={flow} height={320} title={flow.name} subtitle={flow.purpose} />
    </div>
  );
}

function FavoriteFlowButton({ flow }: { flow: DataFlow }) {
  const ctx = useContext(FavoriteContext);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!ctx) return null;
  async function save() {
    if (state !== "idle") return;
    setState("saving");
    setErrMsg(null);
    try {
      await ctx!.save(flow);
      setState("saved");
    } catch (e) {
      setState("error");
      setErrMsg(e instanceof Error ? e.message : String(e));
      setTimeout(() => {
        setState("idle");
        setErrMsg(null);
      }, 3000);
    }
  }

  const saved = state === "saved";
  const isBusy = state === "saving";
  return (
    <button
      onClick={save}
      disabled={isBusy || saved}
      title={
        state === "error"
          ? errMsg || "收藏失败"
          : saved
          ? "已收藏到当前分支"
          : "收藏这张流程图到当前分支"
      }
      className={`flex flex-shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
        saved
          ? "border-amber-300 bg-amber-50 text-amber-700"
          : state === "error"
          ? "border-red-300 bg-red-50 text-red-700"
          : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <Star
        className={`h-3 w-3 ${saved ? "fill-amber-400 text-amber-500" : ""}`}
      />
      {isBusy ? "收藏中" : saved ? "已收藏" : "收藏"}
    </button>
  );
}

function ToolChip({ tool, input }: { tool: string; input?: any }) {
  const summary = summarizeInput(tool, input);
  return (
    <div className="my-1 flex items-start gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground">
      <span className="mt-0.5">🔧</span>
      <div className="min-w-0 flex-1">
        <span className="font-mono font-medium text-foreground">{tool}</span>
        {summary && (
          <span className="ml-1.5 break-all font-mono">{summary}</span>
        )}
      </div>
    </div>
  );
}

function summarizeInput(tool: string, input?: any): string {
  if (!input || typeof input !== "object") return "";
  if (typeof input.file_path === "string") return input.file_path;
  if (typeof input.path === "string") return input.path;
  if (typeof input.command === "string") return input.command.slice(0, 120);
  if (typeof input.pattern === "string") return input.pattern.slice(0, 120);
  if (typeof input.query === "string") return input.query.slice(0, 120);
  if (typeof input.raw === "string") return input.raw.slice(0, 120);
  const s = JSON.stringify(input);
  return s.length > 120 ? s.slice(0, 120) + "…" : s;
}
