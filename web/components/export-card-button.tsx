"use client";

import { useState, type RefObject } from "react";
import { Download, Loader2 } from "lucide-react";
import { exportNodeAsPng } from "@/lib/export-card";
import { useT } from "@/lib/i18n";

export function ExportCardButton({
  targetRef,
  repoName,
  branch,
  sectionTitle,
  sectionSlug,
  expandScrollable = false,
}: {
  targetRef: RefObject<HTMLElement | null>;
  repoName: string;
  branch: string;
  sectionTitle: string;
  sectionSlug: string;
  expandScrollable?: boolean;
}) {
  const { t } = useT();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportPng() {
    if (!targetRef.current) {
      setError(t("export.failed"));
      return;
    }

    setExporting(true);
    setError(null);
    try {
      await exportNodeAsPng(targetRef.current, {
        repoName,
        branch,
        sectionTitle,
        sectionSlug,
        generatedByLabel: t("export.generated_by"),
        expandScrollable,
      });
    } catch {
      setError(t("export.failed"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div data-export-ignore className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={exportPng}
        disabled={exporting}
        title={t("export.png")}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        {exporting ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Download className="h-3 w-3" />
        )}
        {exporting ? t("export.exporting") : t("export.png")}
      </button>
      {error && (
        <span className="text-[10px] text-red-600" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
