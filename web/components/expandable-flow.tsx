"use client";
import * as React from "react";
import { FlowGraph, FlowLegend } from "@/components/data-flow-explorer";
import type { DataFlow } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Maximize2, X } from "lucide-react";

/** A FlowGraph wrapper that provides a "fullscreen" affordance so a small
 *  in-chat / in-panel diagram can be expanded to a large modal.
 */
export function ExpandableFlow({
  flow,
  height = 320,
  title,
  subtitle,
}: {
  flow: DataFlow;
  height?: number;
  title?: string;
  subtitle?: string;
}) {
  const { locale } = useT();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <div className="group relative overflow-hidden rounded border border-border bg-background">
        <button
          onClick={() => setOpen(true)}
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground opacity-70 shadow-sm transition-opacity hover:text-foreground group-hover:opacity-100"
          title={locale === "zh" ? "放大查看" : "Expand"}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <FlowGraph flow={flow} height={height} />
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex h-[85vh] w-[92vw] max-w-[1600px] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between border-b border-border px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-base">📊</span>
                  <h2 className="truncate text-sm font-semibold">
                    {title || flow.name}
                  </h2>
                </div>
                {(subtitle || flow.purpose) && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {subtitle || flow.purpose}
                  </p>
                )}
              </div>
              <button
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                title={locale === "zh" ? "关闭 (ESC)" : "Close (ESC)"}
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="flex-1 overflow-hidden">
              <FlowGraph flow={flow} height="fill" />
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
