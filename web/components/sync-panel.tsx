"use client";
import { useEffect, useState } from "react";
import { api, CheckUpdates, RepoSummary } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatTime } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { RefreshCw, Download } from "lucide-react";

export function SyncPanel({
  repo,
  onSynced,
}: {
  repo: RepoSummary;
  onSynced: () => void;
}) {
  const { t, locale } = useT();
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<CheckUpdates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
    setMessage(null);
  }, [repo.id]);

  async function check() {
    setChecking(true);
    setError(null);
    setMessage(null);
    try {
      setResult(await api.checkUpdates(repo.id));
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setChecking(false);
    }
  }

  async function sync() {
    setSyncing(true);
    setError(null);
    try {
      const r = await api.sync(repo.id);
      const msg =
        locale === "zh"
          ? `已同步 ${r.commit_count} 个 commit，${r.changed_files.length} 个文件变更`
          : `Synced ${r.commit_count} commits · ${r.changed_files.length} files changed`;
      setMessage(msg);
      setResult(null);
      onSynced();
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setSyncing(false);
    }
  }

  const heading = locale === "zh" ? "同步与迭代跟进" : "Sync & iteration tracking";
  const emptyHint =
    locale === "zh"
      ? "点击\"检查更新\"查看远端有多少新 commit。"
      : "Click \"Check for updates\" to see how many new commits are on the remote.";
  const remoteHead = locale === "zh" ? "远端" : "Remote";

  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-semibold">{heading}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("landing.last_synced")} {formatTime(repo.last_synced_at)}
              {repo.last_synced_sha && (
                <span className="ml-2 font-mono">
                  ({repo.last_synced_sha.slice(0, 8)})
                </span>
              )}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={check} disabled={checking}>
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            {checking ? t("sync.checking") : t("sync.check_button")}
          </Button>
        </div>

        {error && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </div>
        )}

        {result && (
          <div className="rounded-md border border-border bg-muted/40 p-4">
            {result.new_commits === 0 ? (
              <p className="text-sm">
                <span className="font-semibold">{t("sync.up_to_date")}</span>{" "}
                <span className="text-muted-foreground">
                  {remoteHead} {result.remote_sha.slice(0, 8)}
                </span>
              </p>
            ) : (
              <>
                <p className="mb-3 text-sm">
                  <span className="font-semibold">
                    {t("sync.new_commits", {
                      n: result.new_commits,
                      branch: result.remote_ref,
                    })}
                  </span>{" "}
                  <Badge variant="warning" className="ml-1">
                    {result.remote_ref}
                  </Badge>
                </p>
                <ul className="mb-4 max-h-48 space-y-1.5 overflow-y-auto text-xs">
                  {result.commits.slice(0, 20).map((c) => (
                    <li key={c.sha} className="flex gap-2">
                      <span className="font-mono text-muted-foreground">
                        {c.short_sha}
                      </span>
                      <span className="truncate">
                        {c.message.split("\n")[0]}
                      </span>
                    </li>
                  ))}
                </ul>
                <Button onClick={sync} disabled={syncing}>
                  <Download className="h-4 w-4" />
                  {syncing ? t("sync.syncing") : t("sync.sync_button")}
                </Button>
              </>
            )}
          </div>
        )}

        {!result && !error && !message && (
          <p className="text-sm text-muted-foreground">{emptyHint}</p>
        )}
      </CardContent>
    </Card>
  );
}
