"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, displayError } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Check, ChevronDown, GitBranch, Loader2, Cloud } from "lucide-react";

interface Branch {
  name: string;
  is_current: boolean;
  is_remote: boolean;
  upstream: string | null;
}

export function BranchSelector({
  repoId,
  currentBranch,
  isClean,
  onSwitched,
}: {
  repoId: string;
  currentBranch: string | null;
  isClean: boolean | null;
  onSwitched: () => void;
}) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  async function fetchBranches() {
    setLoading(true);
    setError(null);
    try {
      const r = await api.repoBranches(repoId);
      setBranches(r.branches);
    } catch (e) {
      setError(displayError(e));
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    if (!open) fetchBranches();
    setOpen((v) => !v);
    setFilter("");
  }

  async function pick(branch: string) {
    if (branch === currentBranch) {
      setOpen(false);
      return;
    }
    if (isClean === false) {
      setError(t("branch.dirty_warning"));
      return;
    }
    setSwitching(branch);
    setError(null);
    try {
      await api.repoCheckout(repoId, branch);
      setOpen(false);
      onSwitched();
    } catch (e) {
      setError(displayError(e));
    } finally {
      setSwitching(null);
    }
  }

  const { local, remote } = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const filt = f
      ? branches.filter((b) => b.name.toLowerCase().includes(f))
      : branches;
    return {
      local: filt.filter((b) => !b.is_remote),
      remote: filt.filter((b) => b.is_remote),
    };
  }, [branches, filter]);

  return (
    <div ref={ref} className="relative inline-block">
      <button
        onClick={toggle}
        disabled={!currentBranch}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
      >
        <GitBranch className="h-3 w-3" />
        <span>{currentBranch || "—"}</span>
        <ChevronDown className="h-3 w-3" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-80 rounded-md border border-border bg-card shadow-lg">
          <div className="border-b border-border p-2">
            <input
              ref={inputRef}
              placeholder={locale === "zh" ? "搜索分支名…" : "Search branches…"}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full rounded border border-border bg-background px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          {isClean === false && (
            <div className="border-b border-border bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              ⚠️ {t("branch.dirty_warning")}
            </div>
          )}
          {loading && (
            <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("landing.loading")}
            </div>
          )}
          {!loading && (
            <div className="max-h-96 overflow-y-auto">
              {local.length > 0 && (
                <div>
                  <div className="px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {locale === "zh" ? "本地分支" : "Local branches"}
                  </div>
                  <ul>
                    {local.map((b) => (
                      <BranchRow
                        key={b.name}
                        b={b}
                        switching={switching}
                        disabled={isClean === false}
                        onPick={pick}
                      />
                    ))}
                  </ul>
                </div>
              )}
              {remote.length > 0 && (
                <div>
                  <div className="mt-1 border-t border-border px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {locale === "zh"
                      ? "远程分支（选择后自动创建本地跟踪分支）"
                      : "Remote branches (creates a local tracking branch on pick)"}
                  </div>
                  <ul>
                    {remote.map((b) => (
                      <BranchRow
                        key={b.name}
                        b={b}
                        switching={switching}
                        disabled={isClean === false}
                        onPick={pick}
                      />
                    ))}
                  </ul>
                </div>
              )}
              {local.length === 0 && remote.length === 0 && !error && (
                <div className="px-3 py-3 text-xs text-muted-foreground">
                  {filter
                    ? locale === "zh"
                      ? "无匹配的分支"
                      : "No branches match"
                    : locale === "zh"
                    ? "没有分支"
                    : "No branches"}
                </div>
              )}
            </div>
          )}
          {error && (
            <div className="border-t border-border bg-red-50 px-3 py-2 text-[11px] text-red-800">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function BranchRow({
  b,
  switching,
  disabled,
  onPick,
}: {
  b: Branch;
  switching: string | null;
  disabled: boolean;
  onPick: (name: string) => void;
}) {
  const isCur = b.is_current;
  const isSw = switching === b.name;
  const clickDisabled = !!switching || isCur || disabled;
  return (
    <li>
      <button
        onClick={() => onPick(b.name)}
        disabled={clickDisabled}
        className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
          isCur ? "bg-primary/10 text-primary" : "hover:bg-muted"
        } ${clickDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
      >
        <span className="w-3 flex-shrink-0">
          {isSw ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : isCur ? (
            <Check className="h-3 w-3" />
          ) : b.is_remote ? (
            <Cloud className="h-3 w-3 text-muted-foreground" />
          ) : (
            <GitBranch className="h-3 w-3 text-muted-foreground" />
          )}
        </span>
        <span className="flex-1 truncate font-mono">{b.name}</span>
        {b.upstream && (
          <span className="truncate font-mono text-[10px] text-muted-foreground">
            → {b.upstream}
          </span>
        )}
      </button>
    </li>
  );
}
