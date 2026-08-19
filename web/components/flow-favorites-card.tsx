"use client";
import { useEffect, useRef, useState } from "react";
import { api, FlowFavorite, displayError } from "@/lib/api";
import { FlowGraph, FlowLegend } from "@/components/data-flow-explorer";
import { MarkdownBlock } from "@/components/markdown-block";
import { formatTime } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { ExportCardButton } from "@/components/export-card-button";
import {
  FileText,
  Maximize2,
  MessageSquare,
  Pencil,
  Star,
  Trash2,
  X,
  Check,
} from "lucide-react";

/** Grid of saved items for the current branch. Two shapes coexist: flow
 *  diagrams (kind='flow') and whole assistant answers (kind='message').
 *  Empty state points users at the ⭐ actions in the chat panel. */
export function FlowFavoritesCard({
  repoId,
  repoName,
  branch,
  refreshKey,
}: {
  repoId: string;
  repoName: string;
  branch: string;
  /** Bump this to force a refetch (e.g. after chat saves a new favorite). */
  refreshKey?: number;
}) {
  const { locale } = useT();
  const [items, setItems] = useState<FlowFavorite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState<FlowFavorite | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    if (!branch) return;
    setLoading(true);
    setError(null);
    api
      .listFavorites(repoId, branch)
      .then((rows) => setItems(rows))
      .catch((e) => setError(displayError(e)))
      .finally(() => setLoading(false));
  }, [repoId, branch, refreshKey]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  async function rename(fav: FlowFavorite, newName: string) {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === fav.name) {
      setEditing(null);
      return;
    }
    try {
      const updated = await api.updateFavorite(repoId, fav.id, { name: trimmed });
      setItems((prev) => prev.map((r) => (r.id === fav.id ? updated : r)));
      setEditing(null);
    } catch (e) {
      alert(displayError(e));
    }
  }

  async function remove(fav: FlowFavorite) {
    const msg =
      locale === "zh"
        ? `删除收藏「${fav.name}」？`
        : `Delete pinned item "${fav.name}"?`;
    if (!confirm(msg)) return;
    try {
      await api.deleteFavorite(repoId, fav.id);
      setItems((prev) => prev.filter((r) => r.id !== fav.id));
    } catch (e) {
      alert(displayError(e));
    }
  }

  return (
    <>
      {loading && items.length === 0 && (
        <p className="py-6 text-center text-xs text-muted-foreground">
          {locale === "zh" ? "加载中…" : "Loading…"}
        </p>
      )}
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
          {error}
        </p>
      )}
      {!loading && items.length === 0 && !error && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border py-10 text-center">
          <Star className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium">
            {locale === "zh" ? "还没有收藏" : "No pinned items yet"}
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            {locale === "zh" ? (
              <>
                在对话框里遇到有用的流程图或整条回答，点右上角{" "}
                <Star className="mx-0.5 inline h-3 w-3" /> 保存到这里 —— 分支间独立。
              </>
            ) : (
              <>
                When you hit a useful diagram or reply in chat, click the{" "}
                <Star className="mx-0.5 inline h-3 w-3" /> in its corner to pin
                it here — scoped per branch.
              </>
            )}
          </p>
        </div>
      )}
      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((f) => (
            <FavoriteCard
              key={f.id}
              fav={f}
              onOpen={() => setFullscreen(f)}
              onEditStart={() => {
                setEditing(f.id);
                setEditName(f.name);
              }}
              onEditCancel={() => setEditing(null)}
              onEditSave={() => rename(f, editName)}
              onEditNameChange={setEditName}
              editing={editing === f.id}
              editName={editName}
              onDelete={() => remove(f)}
            />
          ))}
        </div>
      )}

      {fullscreen && (
        <FullscreenViewer
          fav={fullscreen}
          repoName={repoName}
          branch={branch}
          onClose={() => setFullscreen(null)}
        />
      )}
    </>
  );
}

/** Full-screen preview of a favorite. Positioned to sit ONLY on the left
 *  half of the viewport — the right side stays occupied by the chat panel
 *  so the user can keep asking follow-up questions while reading. The
 *  right inset is read from the `--chat-panel-right-inset` CSS variable
 *  set by the page root (falls back to 0 when the chat is collapsed or
 *  the variable isn't set). */
function FullscreenViewer({
  fav,
  repoName,
  branch,
  onClose,
}: {
  fav: FlowFavorite;
  repoName: string;
  branch: string;
  onClose: () => void;
}) {
  const { locale } = useT();
  const exportRef = useRef<HTMLDivElement>(null);
  const isMessage = fav.kind === "message";
  const L =
    locale === "zh"
      ? {
          answer: "回答",
          flow: "流程图",
          savedAt: "收藏于",
          close: "关闭 (ESC)",
          missing: "收藏内容缺失",
        }
      : {
          answer: "Reply",
          flow: "Flow",
          savedAt: "Pinned",
          close: "Close (ESC)",
          missing: "Content missing",
        };
  return (
    <div
      className="fixed left-0 top-0 z-50 flex items-stretch bg-black/40 p-4 backdrop-blur-sm"
      style={{
        right: "var(--chat-panel-right-inset, 0px)",
        bottom: 0,
      }}
      onClick={onClose}
    >
      <div
        ref={exportRef}
        className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between border-b border-border px-5 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {isMessage ? (
                <MessageSquare className="h-4 w-4 text-primary" />
              ) : (
                <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              )}
              <h2 className="truncate text-sm font-semibold">{fav.name}</h2>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                {isMessage ? L.answer : L.flow}
              </span>
            </div>
            {!isMessage && fav.flow?.purpose && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {fav.flow.purpose}
              </p>
            )}
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {L.savedAt} {formatTime(fav.created_at)}
            </p>
          </div>
          <div data-export-ignore className="flex flex-shrink-0 items-center gap-2">
            <ExportCardButton
              targetRef={exportRef}
              repoName={repoName}
              branch={branch}
              sectionTitle={fav.name}
              sectionSlug={isMessage ? "pinned-reply" : "pinned-flow"}
              expandScrollable={isMessage}
            />
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              title={L.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        {isMessage ? (
          <div className="flex-1 overflow-y-auto px-6 py-5 text-sm leading-relaxed">
            <MarkdownBlock text={fav.content_md || ""} />
          </div>
        ) : fav.flow ? (
          <>
            <div className="flex-1 overflow-hidden">
              <FlowGraph flow={fav.flow} height="fill" />
            </div>
            <footer className="border-t border-border px-5 py-2">
              <FlowLegend />
            </footer>
          </>
        ) : (
          <div className="flex-1 p-8 text-center text-sm text-muted-foreground">
            {L.missing}
          </div>
        )}
      </div>
    </div>
  );
}

function FavoriteCard({
  fav,
  onOpen,
  onEditStart,
  onEditCancel,
  onEditSave,
  onEditNameChange,
  editing,
  editName,
  onDelete,
}: {
  fav: FlowFavorite;
  onOpen: () => void;
  onEditStart: () => void;
  onEditCancel: () => void;
  onEditSave: () => void;
  onEditNameChange: (v: string) => void;
  editing: boolean;
  editName: string;
  onDelete: () => void;
}) {
  const { locale } = useT();
  const isMessage = fav.kind === "message";
  const L =
    locale === "zh"
      ? {
          answer: "回答",
          flow: "流程图",
          savedAt: "收藏于",
          missing: "内容缺失",
          save: "保存",
          cancel: "取消",
          rename: "重命名",
          del: "删除",
        }
      : {
          answer: "Reply",
          flow: "Flow",
          savedAt: "Pinned",
          missing: "Content missing",
          save: "Save",
          cancel: "Cancel",
          rename: "Rename",
          del: "Delete",
        };
  return (
    <div
      onClick={onOpen}
      role="button"
      className="group cursor-pointer overflow-hidden rounded-md border border-border bg-background transition-shadow hover:shadow-md"
    >
      <div className="pointer-events-none relative" style={{ height: 180 }}>
        {isMessage ? (
          <MessagePreview text={fav.content_md || ""} />
        ) : fav.flow ? (
          <FlowGraph flow={fav.flow} height={180} />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            {L.missing}
          </div>
        )}
        <div className="absolute right-2 top-2 flex items-center gap-1">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-medium ${
              isMessage
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-amber-300 bg-amber-50 text-amber-700"
            }`}
          >
            {isMessage ? (
              <>
                <MessageSquare className="h-2.5 w-2.5" /> {L.answer}
              </>
            ) : (
              <>
                <FileText className="h-2.5 w-2.5" /> {L.flow}
              </>
            )}
          </span>
          <div className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
            <Maximize2 className="h-3 w-3" />
          </div>
        </div>
      </div>
      <div
        className="border-t border-border p-3"
        onClick={(e) => e.stopPropagation()}
      >
        {editing ? (
          <div className="flex items-center gap-1">
            <input
              value={editName}
              onChange={(e) => onEditNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onEditSave();
                if (e.key === "Escape") onEditCancel();
              }}
              autoFocus
              className="flex-1 rounded border border-input bg-background px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <button
              onClick={onEditSave}
              className="flex h-6 w-6 items-center justify-center rounded text-emerald-600 hover:bg-emerald-50"
              title={L.save}
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              onClick={onEditCancel}
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted"
              title={L.cancel}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{fav.name}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {L.savedAt} {formatTime(fav.created_at)}
              </p>
            </div>
            <div className="flex flex-shrink-0 items-center gap-0.5">
              <button
                onClick={onEditStart}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                title={L.rename}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                onClick={onDelete}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-red-50 hover:text-red-600"
                title={L.del}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Preview stub used inside the card grid for saved messages. Full
 *  markdown parsing would render inconsistently at this size, so we
 *  strip most syntax and show a plain-text excerpt. */
function MessagePreview({ text }: { text: string }) {
  const { locale } = useT();
  const codeBlock = locale === "zh" ? "「代码块」" : "[code]";
  const structuredBlock = locale === "zh" ? "「结构化块」" : "[block]";
  const plain = text
    .replace(/```[\s\S]*?```/g, codeBlock)
    .replace(/<[A-Z_]+>[\s\S]*?<\/[A-Z_]+>/g, structuredBlock)
    .replace(/[#*_`>~-]{1,3}/g, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return (
    <div className="h-full overflow-hidden bg-muted/20 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
      <p className="whitespace-pre-wrap break-words line-clamp-[8]">
        {plain.slice(0, 480)}
        {plain.length > 480 ? "…" : ""}
      </p>
    </div>
  );
}
