import type {
  Concept,
  DataFlow,
  DirectoryNode,
  DomainEdge,
  DomainNode,
  FlowNode,
  RepoAnalysis,
} from "./api";

export const SHARE_CARD_WIDTH = 1242;
export const SHARE_CARD_HEIGHT = 1660;

export type ShareCardKey =
  | "cover"
  | "problem"
  | "system"
  | "key-idea"
  | "boundaries"
  | "flow"
  | "reading"
  | "findings"
  | "summary";

export const SHARE_CARD_KEYS: readonly ShareCardKey[] = [
  "cover",
  "problem",
  "system",
  "key-idea",
  "boundaries",
  "flow",
  "reading",
  "findings",
  "summary",
];

export interface ShareCoverCard {
  key: "cover";
  pitch: string;
  metrics: { label: string; value: number }[];
}

export interface ShareProblemCard {
  key: "problem";
  lead: string;
  points: string[];
}

export interface ShareSystemCard {
  key: "system";
  domainCount: number;
  edgeCount: number;
  layers: {
    name: string;
    domains: {
      id: string;
      name: string;
      purpose: string;
      connections: number;
    }[];
  }[];
}

export interface ShareKeyIdeaCard {
  key: "key-idea";
  domain: {
    name: string;
    purpose: string;
    layer: string;
    connections: number;
    impact?: string;
    entryPoint?: string;
  };
}

export interface ShareBoundariesCard {
  key: "boundaries";
  domains: { name: string; layer: string; purpose: string }[];
}

export interface ShareFlowCard {
  key: "flow";
  name: string;
  purpose: string;
  steps: {
    id: string;
    label: string;
    detail?: string;
    decision?: string;
    kind: FlowNode["kind"];
  }[];
  omittedCount: number;
}

export interface ShareReadingCard {
  key: "reading";
  stops: { label: string; path: string; purpose: string }[];
}

export interface ShareFindingsCard {
  key: "findings";
  items: string[];
}

export interface ShareSummaryCard {
  key: "summary";
  takeaways: string[];
  cta: string;
}

export type ShareCardModel =
  | ShareCoverCard
  | ShareProblemCard
  | ShareSystemCard
  | ShareKeyIdeaCard
  | ShareBoundariesCard
  | ShareFlowCard
  | ShareReadingCard
  | ShareFindingsCard
  | ShareSummaryCard;

export interface ShareDeckModel {
  repoName: string;
  locale: "en" | "zh";
  cards: ShareCardModel[];
}

function hasCjk(value: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff]/u.test(value);
}

export function clampShareText(
  value: string | undefined,
  cjkLimit: number,
  latinLimit: number,
): string {
  const normalized = (value || "").replace(/\s+/g, " ").trim();
  const limit = hasCjk(normalized) ? cjkLimit : latinLimit;
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
}

function uniqueText(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = value?.replace(/\s+/g, " ").trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

function narrativePoints(value: string | undefined): string[] {
  return uniqueText(
    (value || "")
      .split(/(?<=[。！？.!?])\s*|[\n；;]+/u)
      .map((part) => part.trim()),
  );
}

function connectionCounts(domains: DomainNode[], edges: DomainEdge[]) {
  const counts = new Map(domains.map((domain) => [domain.id, 0]));
  for (const edge of edges) {
    if (counts.has(edge.from)) counts.set(edge.from, (counts.get(edge.from) || 0) + 1);
    if (counts.has(edge.to)) counts.set(edge.to, (counts.get(edge.to) || 0) + 1);
  }
  return counts;
}

function rankedDomains(
  domains: DomainNode[],
  counts: Map<string, number>,
): DomainNode[] {
  const order = new Map(domains.map((domain, index) => [domain.id, index]));
  return [...domains].sort(
    (left, right) =>
      (counts.get(right.id) || 0) - (counts.get(left.id) || 0) ||
      (order.get(left.id) || 0) - (order.get(right.id) || 0),
  );
}

function selectSystemDomains(
  domains: DomainNode[],
  counts: Map<string, number>,
): DomainNode[] {
  const selected = new Map<string, DomainNode>();
  const layers = Array.from(
    new Set(domains.map((domain) => domain.layer.trim()).filter(Boolean)),
  );
  const ranked = rankedDomains(domains, counts);

  for (const layer of layers) {
    const representative = ranked.find((domain) => domain.layer.trim() === layer);
    if (representative) selected.set(representative.id, representative);
  }
  for (const domain of ranked) {
    if (selected.size >= 7) break;
    selected.set(domain.id, domain);
  }
  return domains.filter((domain) => selected.has(domain.id));
}

function selectBoundaryDomains(
  domains: DomainNode[],
  counts: Map<string, number>,
): DomainNode[] {
  const selected = new Map<string, DomainNode>();
  const ranked = rankedDomains(domains, counts);
  for (const domain of ranked) {
    if (!Array.from(selected.values()).some((item) => item.layer === domain.layer)) {
      selected.set(domain.id, domain);
    }
    if (selected.size === 3) break;
  }
  for (const domain of ranked) {
    if (selected.size === 3) break;
    selected.set(domain.id, domain);
  }
  return Array.from(selected.values());
}

function selectFlowNodes(flow: DataFlow | undefined): {
  nodes: FlowNode[];
  omittedCount: number;
} {
  if (!flow) return { nodes: [], omittedCount: 0 };
  if (flow.nodes.length <= 7) return { nodes: flow.nodes, omittedCount: 0 };

  const selected = new Set<number>([0, 1, flow.nodes.length - 2, flow.nodes.length - 1]);
  const informative = flow.nodes
    .map((node, index) => ({ node, index }))
    .filter(
      ({ node, index }) =>
        index > 1 &&
        index < flow.nodes.length - 2 &&
        (Boolean(node.decides?.trim()) || node.kind === "storage"),
    );
  for (const { index } of informative) {
    if (selected.size >= 7) break;
    selected.add(index);
  }
  for (let index = 2; index < flow.nodes.length - 2 && selected.size < 7; index += 1) {
    selected.add(index);
  }
  const nodes = Array.from(selected)
    .sort((left, right) => left - right)
    .map((index) => flow.nodes[index]);
  return { nodes, omittedCount: flow.nodes.length - nodes.length };
}

function isRepositoryRelativePath(value: string | undefined): value is string {
  const path = value?.trim();
  return Boolean(
    path &&
      !path.startsWith("/") &&
      !path.startsWith("~") &&
      !/^[A-Za-z]:[\\/]/.test(path) &&
      !path.split(/[\\/]+/).includes(".."),
  );
}

function buildReadingStops(
  domains: DomainNode[],
  directories: DirectoryNode[],
  counts: Map<string, number>,
): ShareReadingCard["stops"] {
  const stops: ShareReadingCard["stops"] = [];
  for (const domain of rankedDomains(domains, counts)) {
    if (!isRepositoryRelativePath(domain.entry_point)) continue;
    stops.push({
      label: domain.name,
      path: domain.entry_point.trim(),
      purpose: clampShareText(domain.purpose, 38, 90),
    });
    if (stops.length === 3) return stops;
  }
  for (const directory of directories) {
    if (!isRepositoryRelativePath(directory.path)) continue;
    stops.push({
      label: directory.name,
      path: directory.path.trim(),
      purpose: clampShareText(
        directory.problem_solved || directory.purpose || directory.role,
        38,
        90,
      ),
    });
    if (stops.length === 3) break;
  }
  return stops;
}

function conceptFinding(concept: Concept): string | undefined {
  return concept.without_it || concept.why_key;
}

export function buildShareDeckModel({
  repoName,
  locale,
  analysis,
}: {
  repoName: string;
  locale: "en" | "zh";
  analysis: RepoAnalysis;
}): ShareDeckModel {
  const overview = analysis.overview || {};
  const domains = analysis.domains?.domains || [];
  const edges = analysis.domains?.edges || [];
  const directories = analysis.directories?.directories || [];
  const concepts = analysis.concepts?.concepts || [];
  const flows = analysis.flows?.flows || [];
  const counts = connectionCounts(domains, edges);
  const ranked = rankedDomains(domains, counts);
  const center = ranked[0];
  const selectedSystemDomains = selectSystemDomains(domains, counts);
  const layerNames = Array.from(
    new Set(domains.map((domain) => domain.layer.trim()).filter(Boolean)),
  );
  const flow = flows[0];
  const selectedFlow = selectFlowNodes(flow);
  const readingStops = buildReadingStops(domains, directories, counts);

  const pitch = clampShareText(
    overview.pitch || overview.core_narrative || domains[0]?.purpose,
    62,
    140,
  );
  const problemPoints = uniqueText([
    ...narrativePoints(overview.core_narrative),
    ...(overview.mental_model || []),
    ...domains.map((domain) => domain.purpose),
  ])
    .filter((item) => item !== overview.pitch)
    .slice(0, 3)
    .map((item) => clampShareText(item, 42, 100));

  const findings = uniqueText([
    ...(overview.one_gotcha || []),
    ...ranked.map((domain) => domain.if_removed),
    ...concepts.map(conceptFinding),
    ...domains.map((domain) => domain.purpose),
  ])
    .slice(0, 3)
    .map((item) => clampShareText(item, 46, 110));

  const centerTakeaway = center
    ? locale === "zh"
      ? `${center.name}连接 ${counts.get(center.id) || 0} 个关键关系，是优先阅读的架构中心。`
      : `${center.name} has ${counts.get(center.id) || 0} key connections and is the first architecture center to read.`
    : undefined;
  const readingTakeaway = readingStops[0]
    ? locale === "zh"
      ? `代码从 ${readingStops[0].path} 开始读。`
      : `Start reading the code at ${readingStops[0].path}.`
    : undefined;
  const takeaways = uniqueText([
    overview.mental_model?.[0] || overview.pitch,
    centerTakeaway,
    flow?.purpose,
    readingTakeaway,
  ])
    .slice(0, 3)
    .map((item) => clampShareText(item, 48, 115));

  const cards: ShareCardModel[] = [
    {
      key: "cover",
      pitch,
      metrics: [
        { label: locale === "zh" ? "服务领域" : "domains", value: domains.length },
        { label: locale === "zh" ? "架构层级" : "layers", value: layerNames.length },
        { label: locale === "zh" ? "关键流程" : "flows", value: flows.length },
      ],
    },
    {
      key: "problem",
      lead: clampShareText(overview.core_narrative || pitch, 90, 180),
      points: problemPoints,
    },
    {
      key: "system",
      domainCount: domains.length,
      edgeCount: edges.length,
      layers: layerNames.map((layer) => ({
        name: layer,
        domains: selectedSystemDomains
          .filter((domain) => domain.layer.trim() === layer)
          .map((domain) => ({
            id: domain.id,
            name: clampShareText(domain.name, 14, 30),
            purpose: clampShareText(domain.purpose, 24, 60),
            connections: counts.get(domain.id) || 0,
          })),
      })),
    },
    {
      key: "key-idea",
      domain: {
        name: center?.name || repoName,
        purpose: clampShareText(center?.purpose, 60, 140),
        layer: center?.layer || "",
        connections: center ? counts.get(center.id) || 0 : 0,
        impact: center?.if_removed
          ? clampShareText(center.if_removed, 60, 140)
          : undefined,
        entryPoint: isRepositoryRelativePath(center?.entry_point)
          ? center.entry_point.trim()
          : undefined,
      },
    },
    {
      key: "boundaries",
      domains: selectBoundaryDomains(domains, counts).map((domain) => ({
        name: clampShareText(domain.name, 16, 34),
        layer: domain.layer,
        purpose: clampShareText(domain.purpose, 48, 110),
      })),
    },
    {
      key: "flow",
      name: clampShareText(flow?.name, 24, 54),
      purpose: clampShareText(flow?.purpose, 58, 135),
      steps: selectedFlow.nodes.map((node) => ({
        id: node.id,
        label: clampShareText(node.label, 18, 42),
        detail: node.detail ? clampShareText(node.detail, 24, 58) : undefined,
        decision: node.decides ? clampShareText(node.decides, 22, 54) : undefined,
        kind: node.kind,
      })),
      omittedCount: selectedFlow.omittedCount,
    },
    { key: "reading", stops: readingStops },
    { key: "findings", items: findings },
    {
      key: "summary",
      takeaways,
      cta: locale === "zh" ? "收藏这张代码阅读地图" : "Save this code reading map",
    },
  ];

  return { repoName, locale, cards };
}
