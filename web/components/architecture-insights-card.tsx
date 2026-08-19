import {
  AlertTriangle,
  BookOpen,
  Boxes,
  GitBranch,
  Network,
} from "lucide-react";
import type { ArchitectureInsights } from "@/lib/architecture-insights";
import type { Locale } from "@/lib/i18n";

export function ArchitectureInsightsCard({
  insights,
  locale,
}: {
  insights: ArchitectureInsights;
  locale: Locale;
}) {
  const L =
    locale === "zh"
      ? {
          shape: "系统整体形态",
          shapeText: `${insights.shape.domainCount} 个服务领域，分布在 ${insights.shape.layerCount} 个层次，通过 ${insights.shape.edgeCount} 条关键依赖协作。`,
          layers: "层次",
          boundaries: "领域边界与职责",
          centers: "依赖中枢",
          connections: "条关联",
          impact: "移除影响",
          entryPoints: "推荐阅读入口",
        }
      : {
          shape: "System shape",
          shapeText: `${insights.shape.domainCount} service domains across ${insights.shape.layerCount} layers, collaborating through ${insights.shape.edgeCount} key dependencies.`,
          layers: "Layers",
          boundaries: "Domain boundaries and responsibilities",
          centers: "Dependency centers",
          connections: "connections",
          impact: "Removal impact",
          entryPoints: "Recommended reading entry points",
        };

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-primary/20 bg-primary/[0.04] p-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary">
            <Network className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">
              {L.shape}
            </h4>
            <p className="mt-1 text-sm font-medium leading-relaxed">
              {L.shapeText}
            </p>
            {insights.shape.layers.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                <span className="font-semibold">{L.layers}：</span>
                {insights.shape.layers.join(" · ")}
              </p>
            )}
          </div>
        </div>
      </section>

      {insights.boundaries.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Boxes className="h-3.5 w-3.5" />
            {L.boundaries}
          </h4>
          <div className="grid gap-2 md:grid-cols-2">
            {insights.boundaries.map((boundary) => (
              <div
                key={boundary.id}
                className="rounded-md border border-border bg-muted/20 p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{boundary.name}</span>
                  {boundary.layer && (
                    <span className="rounded-full bg-background px-2 py-0.5 text-[10px] text-muted-foreground ring-1 ring-border">
                      {boundary.layer}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {boundary.purpose}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {insights.centers.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <GitBranch className="h-3.5 w-3.5" />
            {L.centers}
          </h4>
          <div className="space-y-2">
            {insights.centers.map((center, index) => (
              <div
                key={center.id}
                className="flex gap-3 rounded-md border border-border p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {center.name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {center.connections} {L.connections}
                    </span>
                  </p>
                  {center.impact && (
                    <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>
                        <strong>{L.impact}：</strong>
                        {center.impact}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {insights.entryPoints.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5" />
            {L.entryPoints}
          </h4>
          <ol className="space-y-2">
            {insights.entryPoints.map((entry, index) => (
              <li
                key={`${entry.domain}-${entry.path}`}
                className="flex items-center gap-3 rounded-md bg-muted/40 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-primary">{index + 1}</span>
                <span className="font-medium">{entry.domain}</span>
                <code className="min-w-0 truncate text-muted-foreground">
                  {entry.path}
                </code>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
