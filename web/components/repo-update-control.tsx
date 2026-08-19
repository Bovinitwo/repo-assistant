"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { api, displayError, type RepoSummary } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { updateRepository } from "@/lib/repo-update";
import { formatTime } from "@/lib/utils";

type Notice = { tone: "success" | "error"; text: string } | null;

export function RepoUpdateControl({
  repo,
  onUpdated,
}: {
  repo: RepoSummary;
  onUpdated: () => void | Promise<void>;
}) {
  const { t } = useT();
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setNotice(null);
  }, [repo.id]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function update() {
    setUpdating(true);
    setNotice(null);
    try {
      const result = await updateRepository(repo.id, {
        checkUpdates: api.checkUpdates,
        sync: api.sync,
      });

      if (result.status === "up-to-date") {
        setNotice({ tone: "success", text: t("repo.update_up_to_date") });
        return;
      }

      await onUpdated();
      setNotice({
        tone: "success",
        text: t("repo.update_success", {
          commits: result.commitCount,
          files: result.changedFileCount,
        }),
      });
    } catch (error) {
      setNotice({
        tone: "error",
        text: t("repo.update_failed", { error: displayError(error) }),
      });
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2">
      <span className="whitespace-nowrap text-xs text-muted-foreground">
        {t("repo.last_updated", { time: formatTime(repo.last_synced_at) })}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={update}
        disabled={updating}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${updating ? "animate-spin" : ""}`} />
        {updating ? t("repo.updating") : t("repo.update")}
      </Button>
      {notice && (
        <span
          role="status"
          title={notice.text}
          className={`max-w-72 truncate text-xs ${
            notice.tone === "error" ? "text-red-600" : "text-emerald-700"
          }`}
        >
          {notice.text}
        </span>
      )}
    </div>
  );
}
