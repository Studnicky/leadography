import type { Protocol } from '../worker/protocol.js';

type PocketNode = {
  'count': number;
  'iri': string;
  'label': string;
  'lat': number;
  'lng': number;
  'nodeType': 'pocket';
  'pocketId': string;
  'tier': Protocol.LeadTierType;
};

type EntityNode = {
  'class': string;
  'iri': string;
  'label': string;
  'nodeType': 'entity';
  'properties'?: Record<string, string | number | null>;
  'recordType'?: string;
};

type GraphModelNode = EntityNode | PocketNode;

type GraphModelEdge = {
  'dst': string;
  'predicate': string;
  'predicateLabel': string;
  'src': string;
};

export class GraphModel {
  #nodes: Map<string, GraphModelNode> = new Map();
  #edges: Map<string, GraphModelEdge> = new Map();

  static fromPockets(pockets: readonly Protocol.GeoSegmentMetricsType[]): GraphModel {
    const model = new GraphModel();
    for (const p of pockets) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || p.geoType === 'none') {continue;}
      const node: PocketNode = {
        'count': p.count,
        'iri': p.pocketId,
        'label': `${p.tier} · ${p.h3Cell.slice(0, 6)}`,
        'lat': p.lat,
        'lng': p.lng,
        'nodeType': 'pocket',
        'pocketId': p.pocketId,
        'tier': p.tier
      };
      model.#nodes.set(p.pocketId, node);
    }
    return model;
  }

  merge(subgraph: Protocol.GraphSubgraphType): void {
    for (const n of subgraph.nodes) {
      if (this.#nodes.has(n.iri)) {continue;}
      const node: EntityNode = {
        'class': n.class,
        'iri': n.iri,
        'label': n.label,
        'nodeType': 'entity',
        ...(n.recordType !== undefined ? { 'recordType': n.recordType } : {}),
        ...(n.properties !== undefined ? { 'properties': n.properties } : {})
      };
      this.#nodes.set(n.iri, node);
    }
    for (const e of subgraph.edges) {
      const key = `${e.src}|${e.dst}|${e.predicate}`;
      if (this.#edges.has(key)) {continue;}
      this.#edges.set(key, { 'dst': e.dst, 'predicate': e.predicate, 'predicateLabel': e.predicateLabel, 'src': e.src });
    }
  }

  nodes(): readonly GraphModelNode[] {
    const result = Array.from(this.#nodes.values());
    return result;
  }

  edges(): readonly GraphModelEdge[] {
    const result = Array.from(this.#edges.values());
    return result;
  }
}
