"use client";
import * as React from "react";
import { useCallback, useEffect, useRef, useState, createContext, useContext } from "react";
import {
  api,
  ApiError,
  Conversation,
  displayError,
  EditProposal,
  RepoSummary,
  StoredChatMessage,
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
  Square,
  Plus,
  Pin,
  PinOff,
  Pencil,
  X,
  Check,
} from "lucide-react";
import { MarkdownBlock } from "@/components/markdown-block";
import { ExpandableFlow } from "@/components/expandable-flow";
import type { DataFlow } from "@/lib/api";
import { useT, type Locale } from "@/lib/i18n";
import {
  deriveAnalysisProgress,
  deriveAnalysisTokenUsage,
} from "@/lib/analysis-progress";
import { parseApiDate } from "@/lib/api-time";

/** Context so nested FlowBlock renderings can trigger "save to favorites"
 *  without prop-drilling through TextSegment / MessageBubble. */
const FavoriteContext = createContext<{
  save: (flow: DataFlow) => Promise<void>;
  saveMessage: (name: string, content_md: string) => Promise<void>;
} | null>(null);

/** Context so nested EditBlock can call the PATCH endpoint without
 *  prop-drilling through TextSegment / MessageBubble. */
const EditApplyContext = createContext<{
  apply: (proposal: EditProposal) => Promise<void>;
} | null>(null);

type Role = "user" | "assistant";

/** Best-effort JSON parse for agent-emitted structured blocks.
 *
 *  Agents occasionally produce technically-invalid JSON that a human
 *  reader would still recognize:
 *  - trailing commas: `[1, 2, 3,]`
 *  - curly / full-width quotes swapped in for straight ASCII quotes
 *  - stray leading/trailing whitespace or code-fence artifacts
 *
 *  We try strict parse first; on failure, apply small text rewrites and
 *  parse again. Returns `{ok: true, value}` or `{ok: false, error}`.
 *  Never throws. */
function tryParseJson(
  raw: string
): { ok: true; value: any; repaired: boolean } | { ok: false; error: string } {
  let text = (raw || "").trim();
  // Some agents wrap the JSON in ```json ... ``` even inside our tag.
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  }
  try {
    return { ok: true, value: JSON.parse(text), repaired: false };
  } catch (e1) {
    // Soft-repair pass
    const repaired = text
      // full-width curly double quotes → straight
      .replace(/[“”]/g, '"')
      // full-width curly single quotes → straight
      .replace(/[‘’]/g, "'")
      // remove trailing commas before ] or }
      .replace(/,(\s*[\]}])/g, "$1");
    try {
      return { ok: true, value: JSON.parse(repaired), repaired: true };
    } catch (e2) {
      const msg = e2 instanceof Error ? e2.message : String(e2);
      return { ok: false, error: msg };
    }
  }
}

/** Shared fallback UI for a structured block whose JSON couldn't be
 *  parsed even after soft-repair. Shows the parser error + the raw
 *  offending text (truncated) so the user can inspect and re-ask. */
function ParseFailure({
  title,
  error,
  raw,
}: {
  title: string;
  error: string;
  raw: string;
}) {
  return (
    <div className="my-2 rounded-md border border-red-200 bg-red-50 p-2 text-[10px] text-red-800">
      <p className="mb-1 font-semibold">{title}</p>
      <p className="mb-1 rounded bg-red-100 px-1.5 py-0.5 font-mono">
        {error}
      </p>
      <details>
        <summary className="cursor-pointer">Raw content</summary>
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all font-mono">
          {raw.slice(0, 1500)}
          {raw.length > 1500 ? "…" : ""}
        </pre>
      </details>
    </div>
  );
}


type Segment =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: string; input?: any };

interface Msg {
  role: Role;
  segments: Segment[];
  done?: boolean;
  error?: string;
  sessionId?: string;
  /** "chat" (default) or "analysis". Analysis messages get a post-stream
   *  status check — if the analysis pipeline failed downstream of the
   *  agent's SSE (e.g. couldn't parse the <ANALYSIS> JSON), the error
   *  is surfaced onto this message. */
  kind?: "chat" | "analysis";
  analysisStartedAt?: number;
  analysisText?: string;
  analysisToolResultChars?: number;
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
  /** When set (and its seq changes), fill the input with this text.
   *  `caretHint` (optional): a substring inside `text` — the caret will
   *  be placed at the end of its first occurrence. Handy when the
   *  prefilled text is a template like "…我想：" and you want the user
   *  to start typing right after the colon. */
  prefill?: { text: string; seq: number; caretHint?: string } | null;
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
  const { locale } = useT();
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamRef = useRef<EventSource | null>(null);
  /** Session id of the currently streaming assistant turn — used by the Stop
   *  button to send DELETE /api/agent-sessions/{sid} and by cleanup to know
   *  whether we still have an in-flight subprocess to kill. */
  const activeSessionRef = useRef<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const lastPrefillSeq = useRef<number>(0);
  const lastExtSeq = useRef<number>(0);
  /** true when user is scrolled to (or very close to) the bottom of messages.
   *  Starts as true (initial state = at bottom, no content yet). Flips to
   *  false when the user manually scrolls up so we stop yanking them back. */
  const [stickToBottom, setStickToBottom] = useState(true);

  // Multi-conversation state — a repo can have many isolated chat threads
  // (like Doubao's "新对话"). `activeConvId` drives which thread the panel
  // is currently showing / sending to. `messages` reflects that thread.
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [convMenuOpen, setConvMenuOpen] = useState(false);
  const [renamingCid, setRenamingCid] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  async function refreshConversations(): Promise<Conversation[]> {
    const list = await api.listConversations(repo.id);
    setConversations(list);
    return list;
  }

  /** Reset state and load messages for a specific conversation. Reused by
   *  the mount effect, the [activeConvId] switch effect, and "新对话" flow.
   *  If the loaded conversation's last assistant message is still running,
   *  subscribe to its stream (same resume-after-refresh logic as before). */
  const hydrate = useCallback(
    async (cid: string) => {
      // Detach any prior stream — the UI stops watching. The backend
      // subprocess of another conversation is untouched and keeps running.
      streamRef.current?.close();
      activeSessionRef.current = null;
      setSending(false);
      setStopping(false);
      setMessages([]);

      const { messages: stored } = await api.getChatMessages(repo.id, cid);
      const hydrated: Msg[] = stored.map((m) => {
        if (m.role === "user") {
          return {
            role: "user",
            segments: [{ kind: "text", text: m.content || "" }],
            done: true,
            kind: (m.kind === "analysis" ? "analysis" : "chat") as "chat" | "analysis",
          };
        }
        const status = m.session_status;
        const isRunning = status === "running" || status === "pending";
        const kind = (m.kind === "analysis" ? "analysis" : "chat") as "chat" | "analysis";
        const segments = (m.segments || []) as Segment[];
        return {
          role: "assistant",
          segments,
          done: !isRunning,
          error:
            kind === "analysis" && status === "failed"
              ? locale === "zh"
                ? "分析失败"
                : "Analysis failed"
              : undefined,
          sessionId: m.session_id,
          kind,
          analysisStartedAt: isRunning ? parseApiDate(m.created_at).getTime() : undefined,
          analysisText:
            kind === "analysis"
              ? segments
                  .filter((segment): segment is Extract<Segment, { kind: "text" }> => segment.kind === "text")
                  .map((segment) => segment.text)
                  .join("")
              : undefined,
          analysisToolResultChars: kind === "analysis" ? 0 : undefined,
        };
      });
      setMessages(hydrated);
      const last = hydrated[hydrated.length - 1];
      const lastRaw = stored[stored.length - 1];
      if (last && last.role === "assistant" && !last.done && last.sessionId) {
        setSending(true);
        subscribeStream(last.sessionId, lastRaw?.last_seq || 0);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [repo.id]
  );

  useEffect(() => {
    api.listAgents().then((list) => {
      const selected = list.find((agent) => agent.is_default) || list[0];
      if (selected) setSelectedAgent(selected.id);
    });
    // Fetch conversations for the repo. Pick the most recent as active;
    // if the repo has none (fresh install, unlikely because backfill
    // creates one) POST to make a default.
    (async () => {
      let list = await refreshConversations();
      if (list.length === 0) {
        await api.createConversation(repo.id);
        list = await refreshConversations();
      }
      setActiveConvId(list[0]?.id || null);
    })();
    return () => streamRef.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.id]);

  // When the active conversation changes, load its messages. This covers
  // both first-mount (activeConvId flips from null → id) and user-triggered
  // switches from the dropdown.
  useEffect(() => {
    if (!activeConvId) return;
    hydrate(activeConvId);
  }, [activeConvId, hydrate]);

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

  // React to prefill from parent (e.g. "在对话框中深入讨论" / "让 AI 帮我改")
  useEffect(() => {
    if (!prefill) return;
    if (prefill.seq === lastPrefillSeq.current) return;
    lastPrefillSeq.current = prefill.seq;
    setInput(prefill.text);
    // Compute where the caret should land. `caretHint` (optional) is a
    // substring in the prefilled text; if present, place the caret at
    // the end of its first occurrence — useful when the prefill has a
    // template like "…我想：" and we want the caret right after "："
    // so the user can start typing their intent.
    const hint = prefill.caretHint;
    const idx =
      hint && prefill.text.indexOf(hint) >= 0
        ? prefill.text.indexOf(hint) + hint.length
        : prefill.text.length;
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(idx, idx);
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
      kind: "analysis",
    };
    const assistantMsg: Msg = {
      role: "assistant",
      segments: [],
      kind: "analysis",
      analysisStartedAt: Date.now(),
      analysisText: "",
      analysisToolResultChars: 0,
    };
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
      if (m.kind === "analysis") {
        return { ...m, analysisText: (m.analysisText || "") + chunk };
      }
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
    updateLastAssistant((m) =>
      m.kind === "analysis"
        ? m
        : { ...m, segments: [...m.segments, { kind: "tool", tool, input }] }
    );
  }

  function appendToolResult(output: string) {
    updateLastAssistant((m) =>
      m.kind === "analysis"
        ? {
            ...m,
            analysisToolResultChars:
              (m.analysisToolResultChars || 0) + output.length,
          }
        : m
    );
  }

  function subscribeStream(sessionId: string, sinceSeq?: number) {
    streamRef.current?.close();
    activeSessionRef.current = sessionId;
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
    const onToolResult = (e: MessageEvent) => {
      try {
        const ev = JSON.parse(e.data);
        if (typeof ev.output === "string") appendToolResult(ev.output);
      } catch {}
    };
    const onFinish = () => {
      updateLastAssistant((m) =>
        m.kind === "analysis" ? m : { ...m, done: true }
      );
    };

    es.addEventListener("text", onText as any);
    es.addEventListener("message", onText as any);
    es.addEventListener("tool_use", onTool as any);
    es.addEventListener("tool_result", onToolResult as any);
    es.addEventListener("error", onError as any);
    es.addEventListener("finish", onFinish as any);
    es.addEventListener("done", () => {
      onFinish();
      es.close();
      activeSessionRef.current = null;
      setSending(false);
      setStopping(false);
      // Analysis runs can succeed at the SSE level (subprocess exited 0)
      // but still fail downstream — e.g. the agent didn't emit a valid
      // <ANALYSIS>…</ANALYSIS> block, so `_finalize` marks the analysis
      // row as failed. That failure isn't in the event stream, so we
      // poll for it once the stream closes and decorate the message.
      checkAnalysisPostStream();
    });
  }

  /** After the SSE stream for an analysis-piped session closes, look up
   *  the latest analysis row and, if it failed, attach the error onto
   *  the assistant message. Chat turns (kind='chat') don't have this
   *  post-stream failure mode so we skip. */
  const branchKeyForCheck = repo.current_branch || repo.default_branch || "";
  async function checkAnalysisPostStream() {
    // Snapshot current state via a functional setState so we don't
    // race with in-flight updates.
    let shouldCheck = false;
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === "assistant" && last.kind === "analysis") {
        shouldCheck = true;
      }
      return prev;
    });
    if (!shouldCheck || !branchKeyForCheck) return;
    try {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const a = await api.latestAnalysis(repo.id, branchKeyForCheck);
        if (a && a.status !== "running" && a.status !== "pending") {
          updateLastAssistant((m) => ({
            ...m,
            done: true,
            error:
              a.status === "failed"
                ? locale === "zh"
                  ? `分析失败：${a.error || "未知错误"}`
                  : `Analysis failed: ${a.error || "Unknown error"}`
                : undefined,
          }));
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
      updateLastAssistant((m) => ({ ...m, done: true }));
    } catch {
      // ignore — the left card also shows the failure
    }
  }

  async function stop() {
    const sid = activeSessionRef.current;
    if (!sid || stopping) return;
    setStopping(true);
    try {
      await api.cancelSession(sid);
      // Server will emit `finish` / `done` via the SSE stream; onFinish clears
      // sending/stopping state. If the stream is already torn down we still
      // want the UI to unlock, so:
      streamRef.current?.close();
      activeSessionRef.current = null;
      updateLastAssistant((m) => ({
        ...m,
        done: true,
        error: locale === "zh" ? "已停止" : "Stopped",
      }));
      setSending(false);
    } catch (e) {
      updateLastAssistant((m) => ({ ...m, error: displayError(e) }));
    } finally {
      setStopping(false);
    }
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
      ? `${text || (locale === "zh" ? "(附图)" : "(image attached)")}\n📎 ${
          locale === "zh"
            ? `附图 ${attachments.length} 张`
            : `${attachments.length} image(s) attached`
        }`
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
        text || (locale === "zh" ? "(见附图)" : "(see attached image)"),
        history,
        filesToSend,
        undefined, // audience_level — backend hardcoded to novice
        activeConvId || undefined
      );
      subscribeStream(r.session_id);

      // Auto-title on first turn: if the current conversation has no
      // title yet, use the first 15 chars of the user question. Fire
      // and forget — non-critical for the send flow.
      const isFirstTurn =
        messages.filter((m) => m.role === "user").length === 0;
      if (
        isFirstTurn &&
        activeConvId &&
        activeConv &&
        !activeConv.title &&
        text
      ) {
        const title = text.slice(0, 15) + (text.length > 15 ? "…" : "");
        api
          .updateConversation(repo.id, activeConvId, { title })
          .then(() => refreshConversations())
          .catch(() => {});
      } else {
        // Bump ordering: backend already touched updated_at via
        // append_pair, so just re-fetch to reorder the dropdown.
        refreshConversations().catch(() => {});
      }
    } catch (e) {
      const msg = displayError(e);
      updateLastAssistant((m) => ({ ...m, error: msg, done: true }));
      setSending(false);
    }
  }

  function clearChat() {
    if (!activeConvId) return;
    const clearMsg =
      locale === "zh"
        ? "清空当前对话的历史（不影响已完成的分析结果）？"
        : "Clear the current conversation's history? (Won't affect completed analyses.)";
    if (!confirm(clearMsg)) return;
    streamRef.current?.close();
    api.clearChatMessages(repo.id, activeConvId).catch(() => {});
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
        aria-label={locale === "zh" ? "打开对话" : "Open chat"}
      >
        <MessageCircle className="h-6 w-6" />
      </button>
    );
  }

  const branchKey = repo.current_branch || repo.default_branch || "";
  const noBranchErr =
    locale === "zh"
      ? "当前没有可识别的分支，无法收藏"
      : "No branch context — cannot save favorite";
  async function saveFavorite(flow: DataFlow) {
    if (!branchKey) throw new Error(noBranchErr);
    await api.createFavorite(repo.id, {
      branch: branchKey,
      kind: "flow",
      name: flow.name || (locale === "zh" ? "未命名流程图" : "Untitled flow"),
      flow,
    });
    onFavoriteAdded?.();
  }
  async function saveMessageFavorite(name: string, content_md: string) {
    if (!branchKey) throw new Error(noBranchErr);
    await api.createFavorite(repo.id, {
      branch: branchKey,
      kind: "message",
      name: name || (locale === "zh" ? "未命名回答" : "Untitled reply"),
      content_md,
    });
    onFavoriteAdded?.();
  }
  async function applyEdit(proposal: EditProposal) {
    if (!branchKey)
      throw new Error(
        locale === "zh"
          ? "当前没有可识别的分支，无法应用编辑"
          : "No branch context — cannot apply edit"
      );
    await api.patchAnalysisSection(repo.id, {
      branch: branchKey,
      section: proposal.section,
      ops: proposal.ops,
    });
    // Tell the architecture panel to refresh its section cards.
    window.dispatchEvent(
      new CustomEvent("analysis-edited", {
        detail: { repoId: repo.id, branch: branchKey, section: proposal.section },
      })
    );
  }

  return (
    <FavoriteContext.Provider value={{ save: saveFavorite, saveMessage: saveMessageFavorite }}>
    <EditApplyContext.Provider value={{ apply: applyEdit }}>
    <aside
      // `contain: layout paint style` isolates the chat panel from the rest
      // of the page — DOM changes here (streaming tokens, message re-renders)
      // won't cause reflow that could nudge the main content's scroll.
      // `overflowAnchor: none` on top of that disables the browser's
      // scroll-anchoring behavior for this subtree.
      style={{ contain: "layout paint style", overflowAnchor: "none" } as React.CSSProperties}
      className="flex h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm"
    >
      <header className="relative flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <MessageCircle className="h-4 w-4 flex-shrink-0 text-primary" />
          <button
            onClick={() => setConvMenuOpen((o) => !o)}
            className="flex min-w-0 items-center gap-1 rounded px-1 py-0.5 text-sm font-semibold transition-colors hover:bg-muted"
            title={locale === "zh" ? "切换 / 新建对话" : "Switch / new conversation"}
          >
            <span className="truncate">
              {activeConv?.title || (locale === "zh" ? "未命名对话" : "Untitled conversation")}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 flex-shrink-0 text-muted-foreground transition-transform ${
                convMenuOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {sending && (
            <Badge variant="warning" className="flex-shrink-0 text-[10px]">
              {locale === "zh" ? "思考中" : "Thinking"}
            </Badge>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              title={locale === "zh" ? "清空当前对话" : "Clear current conversation"}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onToggle && (
            <button
              onClick={onToggle}
              title={locale === "zh" ? "折叠" : "Collapse"}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {convMenuOpen && (
          <ConversationMenu
            conversations={conversations}
            activeId={activeConvId}
            onClose={() => setConvMenuOpen(false)}
            onSelect={(cid) => {
              setActiveConvId(cid);
              setConvMenuOpen(false);
            }}
            onCreate={async () => {
              const c = await api.createConversation(repo.id);
              await refreshConversations();
              setActiveConvId(c.id);
              setConvMenuOpen(false);
            }}
            onTogglePin={async (cid, pinned) => {
              await api.updateConversation(repo.id, cid, { pinned });
              await refreshConversations();
            }}
            onDelete={async (cid) => {
              if (!confirm(locale === "zh"
                ? "删除这个对话？（历史消息保留，可后台恢复）"
                : "Delete this conversation? (Messages are kept and can be recovered.)"
              )) return;
              await api.deleteConversation(repo.id, cid);
              const list = await refreshConversations();
              if (cid === activeConvId) {
                if (list.length === 0) {
                  const c = await api.createConversation(repo.id);
                  await refreshConversations();
                  setActiveConvId(c.id);
                } else {
                  setActiveConvId(list[0].id);
                }
              }
            }}
            renamingCid={renamingCid}
            renameDraft={renameDraft}
            onStartRename={(cid, currentTitle) => {
              setRenamingCid(cid);
              setRenameDraft(currentTitle || "");
            }}
            onRenameChange={setRenameDraft}
            onRenameCommit={async () => {
              if (!renamingCid) return;
              const t = renameDraft.trim();
              await api.updateConversation(repo.id, renamingCid, {
                title: t || null,
              });
              setRenamingCid(null);
              setRenameDraft("");
              await refreshConversations();
            }}
            onRenameCancel={() => {
              setRenamingCid(null);
              setRenameDraft("");
            }}
          />
        )}
      </header>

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
              {locale === "zh" ? (
                <>
                  <p>问 agent 关于这个代码库的任何问题</p>
                  <p className="text-[10px]">
                    比如：<code>SessionState 是干什么的？</code>
                  </p>
                  <p className="text-[10px]">
                    或：<code>agent 事件流是怎么被解析的？</code>
                  </p>
                </>
              ) : (
                <>
                  <p>Ask the agent anything about this codebase</p>
                  <p className="text-[10px]">
                    e.g. <code>What does SessionState do?</code>
                  </p>
                  <p className="text-[10px]">
                    or <code>How is the agent event stream parsed?</code>
                  </p>
                </>
              )}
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
            ↓ {locale === "zh" ? "回到底部" : "Jump to bottom"}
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
                  title={locale === "zh" ? "移除" : "Remove"}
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
            placeholder={locale === "zh"
              ? "Enter 发送 · Shift+Enter 换行 · 粘贴/拖拽上传图片"
              : "Enter to send · Shift+Enter for newline · paste/drop image"}
            className="flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={sending}
          />
          <Button
            size="icon"
            variant={sending ? "destructive" : "default"}
            onClick={sending ? stop : send}
            disabled={
              stopping ||
              (!sending && !input.trim() && attachments.length === 0)
            }
            title={sending
              ? (locale === "zh" ? "停止当前回答" : "Stop current reply")
              : (locale === "zh" ? "发送" : "Send")}
          >
            {stopping ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : sending ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </footer>
    </aside>
    </EditApplyContext.Provider>
    </FavoriteContext.Provider>
  );
}

function MessageBubbleImpl({ m }: { m: Msg }) {
  const isUser = m.role === "user";
  if (!isUser && m.kind === "analysis") {
    return <AnalysisProgressCard m={m} />;
  }
  const hasContent = m.segments.length > 0;
  const showFavoriteAction =
    !isUser && m.done && hasContent && !m.error;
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
        className={`group relative min-w-0 flex-1 rounded-lg px-3 py-2 text-xs ${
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
        {showFavoriteAction && (
          <div className="absolute -bottom-2 right-2">
            <FavoriteMessageButton message={m} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Memoized so historical messages don't re-render on every keystroke in the
 *  input textarea. `updateLastAssistant` only creates a new object for the
 *  streaming assistant message, leaving earlier messages referentially stable
 *  — so shallow-equal React.memo skips them entirely. */
const MessageBubble = React.memo(MessageBubbleImpl);

const ANALYSIS_TIMELINE = [
  {
    zh: ["扫描仓库结构", "识别入口与主要模块"],
    en: ["Scan repository structure", "Identify entry points and major modules"],
  },
  {
    zh: ["划分服务领域", "建立领域边界和依赖"],
    en: ["Map service domains", "Establish boundaries and dependencies"],
  },
  {
    zh: ["提取核心概念", "关联类型、接口与服务"],
    en: ["Extract core concepts", "Connect types, interfaces, and services"],
  },
  {
    zh: ["还原关键数据流", "梳理端到端运行路径"],
    en: ["Restore key data flows", "Trace end-to-end runtime paths"],
  },
  {
    zh: ["生成可视化结果", "整理并校验最终架构视图"],
    en: ["Generate visual results", "Assemble and validate architecture views"],
  },
] as const;

function AnalysisProgressCard({ m }: { m: Msg }) {
  const { locale } = useT();
  const [now, setNow] = useState(Date.now());
  const startedAt = m.analysisStartedAt;

  useEffect(() => {
    if (m.done) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [m.done]);

  const elapsedSeconds = startedAt
    ? Math.max(0, Math.floor((now - startedAt) / 1000))
    : 0;
  const progress = deriveAnalysisProgress({
    text: m.analysisText || "",
    elapsedSeconds,
    done: !!m.done && !m.error,
  });
  const usage = deriveAnalysisTokenUsage({
    text: m.analysisText || "",
    toolResultChars: m.analysisToolResultChars || 0,
    done: !!m.done,
  });
  const current = ANALYSIS_TIMELINE[progress.stage - 1][locale === "zh" ? "zh" : "en"];
  const elapsed = startedAt
    ? `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(
        elapsedSeconds % 60
      ).padStart(2, "0")}`
    : locale === "zh"
    ? "已结束"
    : "Finished";
  const formatTokens = (tokens: number) =>
    tokens >= 1000
      ? `${(tokens / 1000).toFixed(tokens >= 10000 ? 0 : 1)}k`
      : tokens.toLocaleString();

  return (
    <div className="rounded-xl border border-primary/30 bg-background shadow-sm">
      <div className="flex items-center border-b border-border px-4 py-3">
        <span className="mr-2 h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_0_5px_rgba(99,91,230,0.12)]" />
        <strong className="text-sm">{locale === "zh" ? "架构分析" : "Architecture analysis"}</strong>
        <span className="ml-auto font-mono text-xs text-muted-foreground">{elapsed}</span>
      </div>
      <div className="p-4">
        <p className="text-xs font-semibold text-primary">
          {locale === "zh" ? "当前阶段" : "Current stage"} · {progress.stage} / 5
        </p>
        <h3 className="mt-1 text-lg font-bold">{current[0]}</h3>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {locale === "zh" ? "输入 tokens" : "Input tokens"}
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              ≈ {formatTokens(usage.inputTokens)}
            </p>
          </div>
          <div className="rounded-lg bg-primary/5 px-3 py-2">
            <p className="text-[10px] uppercase tracking-wide text-primary">
              {locale === "zh" ? "输出 tokens" : "Output tokens"}
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-primary">
              ≈ {formatTokens(usage.outputTokens)}
            </p>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
          {!m.done && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}
          {m.done
            ? usage.exact
              ? locale === "zh"
                ? "已按 CLI 总 token 数校准"
                : "Calibrated to the CLI token total"
              : locale === "zh"
              ? "分析完成 · token 数为估算值"
              : "Analysis complete · token counts are estimated"
            : locale === "zh"
            ? "持续接收模型活动 · token 数为实时估算"
            : "Receiving model activity · live token estimate"}
        </p>
        <div className="mt-4 divide-y divide-border">
          {ANALYSIS_TIMELINE.map((labels, index) => {
            const number = index + 1;
            const done = m.done && !m.error ? true : number < progress.stage;
            const active = !m.done && number === progress.stage;
            const text = labels[locale === "zh" ? "zh" : "en"];
            return (
              <div key={number} className="flex gap-3 py-3 first:pt-1 last:pb-1">
                <span
                  className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-bold ${
                    done
                      ? "bg-emerald-100 text-emerald-700"
                      : active
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : number}
                </span>
                <div>
                  <strong className={`text-xs ${active ? "text-foreground" : ""}`}>{text[0]}</strong>
                  {(done || active) && (
                    <p className="mt-1 text-[11px] text-muted-foreground">{text[1]}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {m.error && (
          <div className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{m.error}</div>
        )}
      </div>
    </div>
  );
}

/** Render a text chunk with several structured blocks recognized:
 *  - `<ANALYSIS>...</ANALYSIS>`     → collapsed pill (analyzer JSON, too noisy)
 *  - `<FLOW>{...}</FLOW>`           → inline React Flow diagram (savable)
 *  - `<TIMELINE>{...}</TIMELINE>`   → state-transition timeline
 *  - `<COMPARE>{...}</COMPARE>`     → side-by-side comparison table
 *  - `<MENTAL_MODEL>{...}</MENTAL_MODEL>` → grouped hierarchy card
 *  Everything outside those tags is rendered as GFM Markdown via MarkdownBlock.
 *  Memoized on `text` so ancestor re-renders (e.g. per-keystroke input state)
 *  don't repeatedly re-parse stable text. */
const TextSegment = React.memo(function TextSegment({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  const re = /<(ANALYSIS|FLOW|TIMELINE|COMPARE|MENTAL_MODEL|EDIT)>([\s\S]*?)(<\/\1>|$)/g;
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
        <AnalysisProgressPill key={`a-${idx}`} inner={inner} closed={closed} />
      );
    } else if (tag === "FLOW") {
      parts.push(<FlowBlock key={`f-${idx}`} inner={inner} closed={closed} />);
    } else if (tag === "TIMELINE") {
      parts.push(
        <TimelineBlock key={`tl-${idx}`} inner={inner} closed={closed} />
      );
    } else if (tag === "COMPARE") {
      parts.push(
        <CompareBlock key={`c-${idx}`} inner={inner} closed={closed} />
      );
    } else if (tag === "MENTAL_MODEL") {
      parts.push(
        <MentalModelBlock key={`mm-${idx}`} inner={inner} closed={closed} />
      );
    } else if (tag === "EDIT") {
      parts.push(<EditBlock key={`ed-${idx}`} inner={inner} closed={closed} />);
    }
    cursor = m.index + m[0].length;
    idx++;
  }
  if (cursor < text.length) {
    parts.push(<MarkdownBlock key="t-tail" text={text.slice(cursor)} />);
  }
  return <div>{parts}</div>;
});

function FlowBlock({ inner, closed }: { inner: string; closed: boolean }) {
  const { locale } = useT();
  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        📊 {locale === "zh" ? "流程图生成中…" : "Generating flow…"}
      </span>
    );
  }
  let flow: DataFlow | null = null;
  let parseErr: string | null = null;
  const res = tryParseJson(inner);
  if (res.ok) {
    const parsed = res.value;
    if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
      flow = {
        id: parsed.id || "chat-flow",
        name: parsed.name || (locale === "zh" ? "流程图" : "Flow"),
        purpose: parsed.purpose || "",
        nodes: parsed.nodes,
        edges: parsed.edges,
      };
    } else {
      parseErr =
        locale === "zh"
          ? "JSON 有效但缺少 nodes/edges 数组"
          : "JSON is valid but missing nodes/edges arrays";
    }
  } else {
    parseErr = res.error;
  }

  if (!flow) {
    return (
      <ParseFailure
        title={locale === "zh" ? "流程图 JSON 解析失败" : "Failed to parse flow JSON"}
        error={parseErr || "unknown"}
        raw={inner}
      />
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

interface TimelineData {
  subject?: string;
  purpose?: string;
  states: { id: string; label: string; detail?: string; kind?: string }[];
  transitions: { from: string; to: string; trigger?: string }[];
}

function TimelineBlock({ inner, closed }: { inner: string; closed: boolean }) {
  const { locale } = useT();
  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        ⏱ {locale === "zh" ? "时间线生成中…" : "Generating timeline…"}
      </span>
    );
  }
  let data: TimelineData | null = null;
  let parseErr: string | null = null;
  const res = tryParseJson(inner);
  if (res.ok) {
    const p = res.value;
    if (p && Array.isArray(p.states) && Array.isArray(p.transitions)) {
      data = p;
    } else {
      parseErr =
        locale === "zh"
          ? "JSON 有效但缺少 states/transitions 数组"
          : "JSON is valid but missing states/transitions arrays";
    }
  } else {
    parseErr = res.error;
  }

  if (!data) {
    return (
      <ParseFailure
        title={locale === "zh" ? "时间线 JSON 解析失败" : "Failed to parse timeline JSON"}
        error={parseErr || "unknown"}
        raw={inner}
      />
    );
  }

  return (
    <div className="my-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
      <p className="mb-2">
        <span className="font-semibold">
          ⏱ {data.subject || (locale === "zh" ? "状态转移" : "State transitions")}
        </span>
        {data.purpose && (
          <span className="ml-1 text-muted-foreground">— {data.purpose}</span>
        )}
      </p>
      <ol className="space-y-1.5">
        {data.states.map((s, i) => {
          const kindColor =
            s.kind === "start"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : s.kind === "end"
              ? "border-slate-300 bg-slate-50 text-slate-800"
              : "border-primary/20 bg-primary/5 text-foreground";
          return (
            <li key={s.id} className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-mono text-muted-foreground">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <span
                  className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] ${kindColor}`}
                >
                  {s.label || s.id}
                  {s.kind && (
                    <span className="ml-1 text-[9px] uppercase tracking-wider opacity-70">
                      {s.kind}
                    </span>
                  )}
                </span>
                {s.detail && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {s.detail}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {data.transitions.length > 0 && (
        <div className="mt-3 border-t border-border pt-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {locale === "zh" ? "转移触发条件" : "Transitions"}
          </p>
          <ul className="space-y-0.5">
            {data.transitions.map((t, i) => (
              <li key={i} className="flex items-center gap-1 font-mono text-[11px]">
                <span className="rounded bg-muted px-1 py-0.5">{t.from}</span>
                <span>→</span>
                <span className="rounded bg-muted px-1 py-0.5">{t.to}</span>
                {t.trigger && (
                  <span className="ml-1 text-muted-foreground">· {t.trigger}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface CompareData {
  title?: string;
  columns: string[];
  rows: { aspect: string; cells: string[] }[];
}

function CompareBlock({ inner, closed }: { inner: string; closed: boolean }) {
  const { locale } = useT();
  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        ⚖️ {locale === "zh" ? "对比表生成中…" : "Building comparison…"}
      </span>
    );
  }
  let data: CompareData | null = null;
  let parseErr: string | null = null;
  const res = tryParseJson(inner);
  if (res.ok) {
    const p = res.value;
    if (p && Array.isArray(p.columns) && Array.isArray(p.rows)) {
      data = p;
    } else {
      parseErr =
        locale === "zh"
          ? "JSON 有效但缺少 columns/rows 数组"
          : "JSON is valid but missing columns/rows arrays";
    }
  } else {
    parseErr = res.error;
  }

  if (!data) {
    return (
      <ParseFailure
        title={locale === "zh" ? "对比表 JSON 解析失败" : "Failed to parse comparison JSON"}
        error={parseErr || "unknown"}
        raw={inner}
      />
    );
  }

  return (
    <div className="my-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
      {data.title && (
        <p className="mb-2 font-semibold">⚖️ {data.title}</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              <th className="border border-border bg-muted/60 px-2 py-1 text-left font-semibold text-muted-foreground">
                {locale === "zh" ? "维度" : "Aspect"}
              </th>
              {data.columns.map((col, i) => (
                <th
                  key={i}
                  className="border border-border bg-primary/5 px-2 py-1 text-left font-semibold"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, i) => (
              <tr key={i}>
                <td className="border border-border bg-muted/30 px-2 py-1 font-medium text-muted-foreground">
                  {row.aspect}
                </td>
                {data!.columns.map((_, j) => (
                  <td
                    key={j}
                    className="border border-border bg-background px-2 py-1 align-top leading-relaxed"
                  >
                    {row.cells[j] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface MentalModelData {
  title?: string;
  groups: {
    name: string;
    detail?: string;
    items: { name: string; note?: string }[];
  }[];
}

function MentalModelBlock({
  inner,
  closed,
}: {
  inner: string;
  closed: boolean;
}) {
  const { locale } = useT();
  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        🧠 {locale === "zh" ? "心智模型生成中…" : "Building mental model…"}
      </span>
    );
  }
  let data: MentalModelData | null = null;
  let parseErr: string | null = null;
  const res = tryParseJson(inner);
  if (res.ok) {
    const p = res.value;
    if (p && Array.isArray(p.groups)) {
      data = p;
    } else {
      parseErr =
        locale === "zh"
          ? "JSON 有效但缺少 groups 数组"
          : "JSON is valid but missing groups array";
    }
  } else {
    parseErr = res.error;
  }

  if (!data) {
    return (
      <ParseFailure
        title={locale === "zh" ? "心智模型 JSON 解析失败" : "Failed to parse mental-model JSON"}
        error={parseErr || "unknown"}
        raw={inner}
      />
    );
  }

  return (
    <div className="my-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
      {data.title && <p className="mb-2 font-semibold">🧠 {data.title}</p>}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {data.groups.map((g, i) => (
          <div
            key={i}
            className="rounded border border-border bg-background p-2"
          >
            <p className="text-[11px] font-semibold text-primary">{g.name}</p>
            {g.detail && (
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {g.detail}
              </p>
            )}
            <ul className="mt-1.5 space-y-0.5">
              {g.items.map((it, j) => (
                <li key={j} className="text-[11px]">
                  <span className="font-mono font-medium">{it.name}</span>
                  {it.note && (
                    <span className="ml-1 text-muted-foreground">
                      — {it.note}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

const EDIT_SECTION_LABELS: Record<Locale, Record<string, string>> = {
  en: {
    overview: "5-Minute Onboarding",
    domains: "Service Domains",
    concepts: "Key Concepts",
    directories: "Directory Map",
    flows: "Data Flows",
  },
  zh: {
    overview: "5 分钟入门",
    domains: "服务领域架构",
    concepts: "服务内部关键概念",
    directories: "关键目录结构",
    flows: "关键数据流",
  },
};

function EditBlock({ inner, closed }: { inner: string; closed: boolean }) {
  const { locale } = useT();
  const ctx = useContext(EditApplyContext);
  const [state, setState] = useState<"idle" | "applying" | "applied" | "error">(
    "idle"
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!closed) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
        ✏️ {locale === "zh" ? "修改建议生成中…" : "Drafting edit…"}
      </span>
    );
  }

  let proposal: EditProposal | null = null;
  let parseErr: string | null = null;
  const res = tryParseJson(inner);
  if (res.ok) {
    const parsed = res.value;
    if (
      parsed &&
      typeof parsed.section === "string" &&
      Array.isArray(parsed.ops)
    ) {
      proposal = {
        section: parsed.section,
        explanation: parsed.explanation || "",
        ops: parsed.ops,
      };
    } else {
      parseErr =
        locale === "zh"
          ? "JSON 有效但缺少 section/ops 字段"
          : "JSON valid but missing section/ops fields";
    }
  } else {
    parseErr = res.error;
  }

  if (!proposal) {
    return (
      <ParseFailure
        title={locale === "zh" ? "修改建议 JSON 解析失败" : "Failed to parse edit JSON"}
        error={parseErr || "unknown"}
        raw={inner}
      />
    );
  }

  const sectionLabel =
    EDIT_SECTION_LABELS[locale][proposal.section] || proposal.section;
  const applied = state === "applied";
  const busy = state === "applying";

  async function onApply() {
    if (!ctx || !proposal || busy || applied) return;
    setState("applying");
    setErrMsg(null);
    try {
      await ctx.apply(proposal);
      setState("applied");
    } catch (e) {
      setState("error");
      setErrMsg(e instanceof Error ? e.message : String(e));
      // Auto-recover after 4s so user can retry
      setTimeout(() => {
        setState("idle");
        setErrMsg(null);
      }, 4000);
    }
  }

  return (
    <div
      className={`my-2 rounded-md border p-3 text-xs transition-colors ${
        applied
          ? "border-emerald-300 bg-emerald-50/60"
          : "border-primary/20 bg-primary/5"
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-semibold">
          {applied ? "✅" : "✏️"} {locale === "zh" ? "修改建议" : "Edit proposal"}
        </span>
        <span className="rounded bg-background/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {sectionLabel}
        </span>
        <span className="rounded bg-background/70 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
          {proposal.ops.length} {locale === "zh" ? "个操作" : "ops"}
        </span>
      </div>
      {proposal.explanation && (
        <p className="mb-2 leading-relaxed text-foreground">
          {proposal.explanation}
        </p>
      )}
      <ol className="mb-3 space-y-1">
        {proposal.ops.map((op, i) => (
          <li key={i} className="rounded border border-border bg-background/60 px-2 py-1 text-[11px]">
            <EditOpSummary op={op} />
          </li>
        ))}
      </ol>
      {errMsg && (
        <p className="mb-2 rounded border border-red-200 bg-red-50 p-2 text-[10px] text-red-800">
          {errMsg}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="default"
          onClick={onApply}
          disabled={busy || applied || !ctx}
          className={applied ? "bg-emerald-600 hover:bg-emerald-600" : ""}
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {applied
            ? (locale === "zh" ? "已应用" : "Applied")
            : busy
            ? (locale === "zh" ? "应用中…" : "Applying…")
            : (locale === "zh" ? "应用到当前分析" : "Apply to current analysis")}
        </Button>
        <details className="text-[10px] text-muted-foreground">
          <summary className="cursor-pointer">
            {locale === "zh" ? "查看原始 JSON" : "View raw JSON"}
          </summary>
          <pre className="mt-1 overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[10px] text-slate-100">
            {JSON.stringify(proposal, null, 2)}
          </pre>
        </details>
      </div>
    </div>
  );
}

function EditOpSummary({ op }: { op: EditProposal["ops"][number] }) {
  const { locale } = useT();
  const list = op.list ? ` · ${op.list}` : "";
  if (op.op === "add") {
    const item = op.item || {};
    const label =
      (item as any).name ||
      (item as any).id ||
      (item as any).path ||
      (locale === "zh" ? "(新项)" : "(new item)");
    return (
      <span>
        <span className="mr-1 rounded bg-emerald-100 px-1 font-mono text-emerald-800">
          + {locale === "zh" ? "添加" : "add"}
        </span>
        {list.replace(" · ", "")} · <span className="font-mono">{label}</span>
      </span>
    );
  }
  if (op.op === "remove") {
    return (
      <span>
        <span className="mr-1 rounded bg-red-100 px-1 font-mono text-red-800">
          − {locale === "zh" ? "删除" : "remove"}
        </span>
        {list.replace(" · ", "")} · match{" "}
        <span className="font-mono">{JSON.stringify(op.match)}</span>
      </span>
    );
  }
  // update
  const target = op.match
    ? `match ${JSON.stringify(op.match)}`
    : op.list
    ? `${op.list}`
    : (locale === "zh" ? "顶层字段" : "top-level fields");
  const fieldNames =
    Object.keys(op.fields || {}).join(", ") ||
    (locale === "zh" ? "(无字段)" : "(no fields)");
  return (
    <span>
      <span className="mr-1 rounded bg-amber-100 px-1 font-mono text-amber-800">
        ✎ {locale === "zh" ? "修改" : "update"}
      </span>
      {target}
      {op.list && ` · ${op.list}`} · {locale === "zh" ? "字段" : "fields"}:{" "}
      <span className="font-mono">{fieldNames}</span>
    </span>
  );
}


const ANALYSIS_SECTIONS: { key: string; labelKey: string }[] = [
  { key: "overview", labelKey: "arch.section_overview" },
  { key: "domains", labelKey: "arch.section_domains" },
  { key: "concepts", labelKey: "arch.section_concepts" },
  { key: "directories", labelKey: "arch.section_directories" },
  { key: "flows", labelKey: "arch.section_flows" },
];

function AnalysisProgressPill({
  inner,
  closed,
}: {
  inner: string;
  closed: boolean;
}) {
  const { t, locale } = useT();
  const seen: { key: string; labelKey: string; pos: number }[] = [];
  for (const s of ANALYSIS_SECTIONS) {
    const re = new RegExp(`"${s.key}"\\s*:`);
    const m = re.exec(inner);
    if (m) seen.push({ ...s, pos: m.index });
  }
  seen.sort((a, b) => a.pos - b.pos);

  if (closed) {
    return (
      <span className="mx-1 my-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
        ✅ {locale === "zh"
          ? `分析结果已生成（${seen.length}/${ANALYSIS_SECTIONS.length} 段）`
          : `Analysis complete (${seen.length}/${ANALYSIS_SECTIONS.length} sections)`}
      </span>
    );
  }

  const chars = inner.length;
  const doneCount = Math.max(0, seen.length - 1);
  const currentKey = seen[seen.length - 1]?.key;

  return (
    <div className="my-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs">
      <div className="mb-2 flex items-center gap-2">
        <Loader2 className="h-3.5 w-3.5 flex-shrink-0 animate-spin text-primary" />
        <span className="font-medium text-primary">
          {locale === "zh"
            ? `分析结果生成中 · ${doneCount}/${ANALYSIS_SECTIONS.length} 段已完成`
            : `Building analysis · ${doneCount}/${ANALYSIS_SECTIONS.length} sections done`}
        </span>
        <span className="ml-auto whitespace-nowrap text-[10px] text-muted-foreground">
          {locale === "zh"
            ? `已输出 ${chars.toLocaleString()} 字`
            : `${chars.toLocaleString()} chars written`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1 md:grid-cols-5">
        {ANALYSIS_SECTIONS.map((s) => {
          const hit = seen.find((x) => x.key === s.key);
          const isDone = !!hit && s.key !== currentKey;
          const isCurrent = !!hit && s.key === currentKey;
          const cls = isDone
            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
            : isCurrent
            ? "border-amber-300 bg-amber-50 text-amber-800 animate-pulse"
            : "border-border bg-background text-muted-foreground";
          return (
            <div
              key={s.key}
              className={`rounded border px-2 py-0.5 text-center text-[10px] ${cls}`}
            >
              {isDone ? "✓" : isCurrent ? "◐" : "·"} {t(s.labelKey)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Serialize a rendered assistant message back to markdown-ish text for
 *  storage. Text segments concatenate straight; tool-use chips become a
 *  small line so the saved answer stays self-explanatory. */
function serializeMessage(m: Msg): string {
  const parts: string[] = [];
  for (const s of m.segments) {
    if (s.kind === "text") {
      parts.push(s.text);
    } else {
      const summary = summarizeInput(s.tool, s.input);
      parts.push(`\n\`🔧 ${s.tool}${summary ? " · " + summary : ""}\`\n`);
    }
  }
  return parts.join("").trim();
}

/** Derive a short title from serialized markdown — first heading or first
 *  non-empty line, capped so it fits the favorites grid. */
function deriveMessageTitle(md: string): string {
  const lines = md.split("\n").map((l) => l.trim()).filter(Boolean);
  const heading = lines.find((l) => /^#{1,6}\s+/.test(l));
  const source = heading ? heading.replace(/^#{1,6}\s+/, "") : lines[0] || "";
  const t = source.replace(/[*_`~<>]/g, "").slice(0, 40);
  return t + (source.length > 40 ? "…" : "");
}

function FavoriteMessageButton({ message }: { message: Msg }) {
  const { locale } = useT();
  const ctx = useContext(FavoriteContext);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);
  if (!ctx) return null;

  async function save() {
    if (state !== "idle") return;
    const md = serializeMessage(message);
    if (!md) return;
    setState("saving");
    setErrMsg(null);
    try {
      await ctx!.saveMessage(deriveMessageTitle(md), md);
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
          ? errMsg || (locale === "zh" ? "收藏失败" : "Save failed")
          : saved
          ? (locale === "zh" ? "已收藏到当前分支" : "Saved to current branch")
          : (locale === "zh" ? "收藏这条回答到当前分支" : "Pin this reply to the current branch")
      }
      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] shadow-sm transition-colors ${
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
      {isBusy
        ? (locale === "zh" ? "收藏中" : "Saving")
        : saved
        ? (locale === "zh" ? "已收藏" : "Saved")
        : (locale === "zh" ? "收藏" : "Pin")}
    </button>
  );
}

function FavoriteFlowButton({ flow }: { flow: DataFlow }) {
  const { locale } = useT();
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
          ? errMsg || (locale === "zh" ? "收藏失败" : "Save failed")
          : saved
          ? (locale === "zh" ? "已收藏到当前分支" : "Saved to current branch")
          : (locale === "zh" ? "收藏这张流程图到当前分支" : "Pin this flow to the current branch")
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
      {isBusy
        ? (locale === "zh" ? "收藏中" : "Saving")
        : saved
        ? (locale === "zh" ? "已收藏" : "Saved")
        : (locale === "zh" ? "收藏" : "Pin")}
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

/** Absolute-positioned dropdown under the chat panel header. Shows a
 *  "+ 新对话" button, pinned conversations, then recent conversations.
 *  Click outside closes it; each row supports pin toggle / rename / delete. */
function ConversationMenu({
  conversations,
  activeId,
  onClose,
  onSelect,
  onCreate,
  onTogglePin,
  onDelete,
  renamingCid,
  renameDraft,
  onStartRename,
  onRenameChange,
  onRenameCommit,
  onRenameCancel,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onClose: () => void;
  onSelect: (cid: string) => void;
  onCreate: () => void;
  onTogglePin: (cid: string, pinned: boolean) => void;
  onDelete: (cid: string) => void;
  renamingCid: string | null;
  renameDraft: string;
  onStartRename: (cid: string, currentTitle: string | null) => void;
  onRenameChange: (v: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
}) {
  const { locale } = useT();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) onClose();
    }
    // Attach on next tick so the click that opened the menu doesn't
    // immediately close it via this listener.
    const t = setTimeout(() => document.addEventListener("mousedown", onDoc), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDoc);
    };
  }, [onClose]);

  const pinned = conversations.filter((c) => c.pinned);
  const recent = conversations.filter((c) => !c.pinned);

  return (
    <div
      ref={ref}
      className="absolute left-2 right-2 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-md border border-border bg-card shadow-lg"
    >
      <button
        onClick={onCreate}
        className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/5"
      >
        <Plus className="h-3.5 w-3.5" /> {locale === "zh" ? "新对话" : "New conversation"}
      </button>

      {pinned.length > 0 && (
        <div>
          <div className="flex items-center gap-1 px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Pin className="h-2.5 w-2.5" /> {locale === "zh" ? "置顶" : "Pinned"}
          </div>
          {pinned.map((c) => (
            <ConvRow
              key={c.id}
              c={c}
              active={c.id === activeId}
              renaming={renamingCid === c.id}
              renameDraft={renameDraft}
              onSelect={onSelect}
              onTogglePin={onTogglePin}
              onDelete={onDelete}
              onStartRename={onStartRename}
              onRenameChange={onRenameChange}
              onRenameCommit={onRenameCommit}
              onRenameCancel={onRenameCancel}
            />
          ))}
        </div>
      )}

      <div>
        <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {locale === "zh" ? "最近" : "Recent"}
        </div>
        {recent.length === 0 && (
          <div className="px-3 py-2 text-[11px] text-muted-foreground">
            {locale === "zh" ? "还没有其它对话" : "No other conversations yet"}
          </div>
        )}
        {recent.map((c) => (
          <ConvRow
            key={c.id}
            c={c}
            active={c.id === activeId}
            renaming={renamingCid === c.id}
            renameDraft={renameDraft}
            onSelect={onSelect}
            onTogglePin={onTogglePin}
            onDelete={onDelete}
            onStartRename={onStartRename}
            onRenameChange={onRenameChange}
            onRenameCommit={onRenameCommit}
            onRenameCancel={onRenameCancel}
          />
        ))}
      </div>
    </div>
  );
}

function ConvRow({
  c,
  active,
  renaming,
  renameDraft,
  onSelect,
  onTogglePin,
  onDelete,
  onStartRename,
  onRenameChange,
  onRenameCommit,
  onRenameCancel,
}: {
  c: Conversation;
  active: boolean;
  renaming: boolean;
  renameDraft: string;
  onSelect: (cid: string) => void;
  onTogglePin: (cid: string, pinned: boolean) => void;
  onDelete: (cid: string) => void;
  onStartRename: (cid: string, currentTitle: string | null) => void;
  onRenameChange: (v: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
}) {
  const { locale } = useT();
  return (
    <div
      className={`group flex items-center gap-1 px-3 py-1.5 text-xs transition-colors ${
        active ? "bg-primary/10 text-primary" : "hover:bg-muted"
      }`}
    >
      {renaming ? (
        <input
          autoFocus
          value={renameDraft}
          onChange={(e) => onRenameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onRenameCommit();
            else if (e.key === "Escape") onRenameCancel();
          }}
          onBlur={onRenameCommit}
          className="flex-1 rounded border border-input bg-background px-1.5 py-0.5 text-xs outline-none focus:border-primary"
          placeholder={locale === "zh" ? "对话标题" : "Conversation title"}
        />
      ) : (
        <button
          onClick={() => onSelect(c.id)}
          className="flex-1 truncate text-left"
          title={c.title || (locale === "zh" ? "未命名对话" : "Untitled conversation")}
        >
          {c.title || (
            <span className="text-muted-foreground">
              {locale === "zh" ? "未命名对话" : "Untitled conversation"}
            </span>
          )}
        </button>
      )}
      {!renaming && (
        <div className="flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(c.id, !c.pinned);
            }}
            title={c.pinned
              ? (locale === "zh" ? "取消置顶" : "Unpin")
              : (locale === "zh" ? "置顶" : "Pin")}
            className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
          >
            {c.pinned ? (
              <PinOff className="h-3 w-3" />
            ) : (
              <Pin className="h-3 w-3" />
            )}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onStartRename(c.id, c.title);
            }}
            title={locale === "zh" ? "重命名" : "Rename"}
            className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(c.id);
            }}
            title={locale === "zh" ? "删除对话" : "Delete conversation"}
            className="rounded p-1 text-muted-foreground hover:bg-background hover:text-red-600"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
