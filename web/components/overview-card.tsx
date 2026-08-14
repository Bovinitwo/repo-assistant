"use client";
import { RepoOverview } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Sparkles, BookOpen, Compass, Lightbulb, AlertTriangle } from "lucide-react";

export function OverviewCard({ overview }: { overview: RepoOverview }) {
  const { locale } = useT();
  const hasContent =
    overview.pitch ||
    overview.core_narrative ||
    (overview.mental_model && overview.mental_model.length > 0) ||
    (overview.reading_order && overview.reading_order.length > 0);
  if (!hasContent) return null;

  const L = locale === "zh"
    ? {
        narrative: "一分钟叙事",
        mental: "心智模型",
        reading: "推荐阅读顺序",
        gotchas: "容易踩的坑",
      }
    : {
        narrative: "One-minute narrative",
        mental: "Mental models",
        reading: "Recommended reading order",
        gotchas: "Common gotchas",
      };

  return (
    <div className="space-y-4">
      {overview.pitch && (
        <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3">
          <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <p className="text-sm font-semibold leading-relaxed">{overview.pitch}</p>
        </div>
      )}

      {overview.core_narrative && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="h-3 w-3" /> {L.narrative}
          </h4>
          <p className="whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 text-sm leading-relaxed">
            {overview.core_narrative}
          </p>
        </section>
      )}

      {overview.mental_model && overview.mental_model.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Lightbulb className="h-3 w-3" /> {L.mental}
          </h4>
          <ul className="space-y-1">
            {overview.mental_model.map((m, i) => (
              <li
                key={i}
                className="flex gap-2 rounded-md border border-border bg-background p-2 text-sm"
              >
                <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{m}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {overview.reading_order && overview.reading_order.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Compass className="h-3 w-3" /> {L.reading}
          </h4>
          <ol className="space-y-1">
            {overview.reading_order.map((step, i) => (
              <li
                key={i}
                className="flex gap-2 rounded-md border border-border bg-background p-2 text-sm"
              >
                <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {overview.one_gotcha && overview.one_gotcha.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <AlertTriangle className="h-3 w-3" /> {L.gotchas}
          </h4>
          <ul className="space-y-1">
            {overview.one_gotcha.map((g, i) => (
              <li
                key={i}
                className="rounded-md border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-900"
              >
                {g}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
