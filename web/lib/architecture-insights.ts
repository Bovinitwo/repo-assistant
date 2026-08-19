import type { DomainEdge, DomainNode } from "@/lib/api";

export interface ArchitectureInsights {
  shape: {
    domainCount: number;
    layerCount: number;
    edgeCount: number;
    layers: string[];
  };
  boundaries: {
    id: string;
    name: string;
    purpose: string;
    layer: string;
  }[];
  centers: {
    id: string;
    name: string;
    connections: number;
    impact?: string;
  }[];
  entryPoints: {
    domain: string;
    path: string;
  }[];
}

export function deriveArchitectureInsights(
  domains: DomainNode[],
  edges: DomainEdge[],
): ArchitectureInsights {
  const domainIndex = new Map(domains.map((domain, index) => [domain.id, index]));
  const connections = new Map(domains.map((domain) => [domain.id, 0]));

  for (const edge of edges) {
    if (connections.has(edge.from)) {
      connections.set(edge.from, (connections.get(edge.from) || 0) + 1);
    }
    if (connections.has(edge.to)) {
      connections.set(edge.to, (connections.get(edge.to) || 0) + 1);
    }
  }

  const centers = domains
    .map((domain) => ({
      id: domain.id,
      name: domain.name,
      connections: connections.get(domain.id) || 0,
      impact: domain.if_removed || undefined,
    }))
    .filter((domain) => domain.connections > 0)
    .sort(
      (left, right) =>
        right.connections - left.connections ||
        (domainIndex.get(left.id) || 0) - (domainIndex.get(right.id) || 0),
    )
    .slice(0, 3);

  const domainsById = new Map(domains.map((domain) => [domain.id, domain]));
  const entryPoints = centers
    .map((center) => domainsById.get(center.id))
    .filter(
      (domain): domain is DomainNode => Boolean(domain?.entry_point?.trim()),
    )
    .slice(0, 4)
    .map((domain) => ({
      domain: domain.name,
      path: domain.entry_point!.trim(),
    }));

  const layers = Array.from(
    new Set(domains.map((domain) => domain.layer.trim()).filter(Boolean)),
  );

  return {
    shape: {
      domainCount: domains.length,
      layerCount: layers.length,
      edgeCount: edges.length,
      layers,
    },
    boundaries: domains.slice(0, 5).map((domain) => ({
      id: domain.id,
      name: domain.name,
      purpose: domain.purpose,
      layer: domain.layer,
    })),
    centers,
    entryPoints,
  };
}
