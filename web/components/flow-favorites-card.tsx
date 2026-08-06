"use client";
import { useEffect, useState } from "react";
import { api, DataFlow, FlowFavorite, displayError } from "@/lib/api";
import { FlowGraph, FlowLegend } from "@/components/data-flow-explorer";
import { formatTime } from "@/lib/utils";
import { Maximize2, Pencil, Star, Trash2, X, Check, Loader2 } from "lucide-react";

/** Grid of saved flow diagrams for the current branch. Empty state prompts
 *  users to ⭐ diagrams from chat replies. */
export function FlowFavoritesCard({
  repoId,
  branch,
  refreshKey,
}: {
  repoId: string;
  branch: string;
  /** Bump this to force a refetch (e.g. after chat saves a new favorite). */
  refreshKey?: number;
}) {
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
    if (!confirm(`删除收藏「${fav.name}」？`)) return;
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
        <p className="py-6 text-center text-xs text-muted-foreground">加载中…</p>
      )}
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
          {error}
        </p>
      )}
      {!loading && items.length === 0 && !error && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border py-10 text-center">
          <Star className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium">还没有收藏</p>
          <p className="max-w-md text-xs text-muted-foreground">
            对话框里遇到有用的流程图，点右上角 <Star className="mx-0.5 inline h-3 w-3" /> 保存到这里 —— 分支间独立。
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
          onClick={() => setFullscreen(null)}
        >
          <div
            className="flex h-[85vh] w-[92vw] max-w-[1600px] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between border-b border-border px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  <h2 className="truncate text-sm font-semibold">
                    {fullscreen.name}
                  </h2>
                </div>
                {fullscreen.flow.purpose && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {fullscreen.flow.purpose}
                  </p>
                )}
              </div>
              <button
                onClick={() => setFullscreen(null)}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                title="关闭 (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="flex-1 overflow-hidden">
              <FlowGraph flow={fullscreen.flow} height="fill" />
            </div>
            <footer className="border-t border-border px-5 py-2">
              <FlowLegend />
            </footer>
          </div>
        </div>
      )}
    </>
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
  return (
    <div
      onClick={onOpen}
      role="button"
      className="group cursor-pointer overflow-hidden rounded-md border border-border bg-background transition-shadow hover:shadow-md"
    >
      <div
        className="pointer-events-none relative"
        style={{ height: 180 }}
      >
        <FlowGraph flow={fav.flow} height={180} />
        <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground shadow-sm">
            <Maximize2 className="h-3.5 w-3.5" />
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
              title="保存"
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              onClick={onEditCancel}
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted"
              title="取消"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{fav.name}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                收藏于 {formatTime(fav.created_at)}
              </p>
            </div>
            <div className="flex flex-shrink-0 items-center gap-0.5">
              <button
                onClick={onEditStart}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                title="重命名"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                onClick={onDelete}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-red-50 hover:text-red-600"
                title="删除"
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
