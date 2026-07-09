import type { Protocol } from '../worker/protocol.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

const OFFER_DIMENSION_CLASS = 'urn:leadography:dimension:offer';
const PAGE_DIMENSION_CLASS = 'urn:leadography:dimension:page';
const SOURCE_DIMENSION_CLASS = 'urn:leadography:dimension:source';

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
  #entities: Map<string, EntityNode> = new Map();
  #edges: Map<string, GraphModelEdge> = new Map();

  static fromPockets(pockets: readonly Protocol.GeoSegmentMetricsType[]): GraphModel {
    const model = new GraphModel();
    for (const p of pockets) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || p.geoType === 'none') { continue; }
      model.#dimensionEdge(p.pocketId, p.source, SOURCE_DIMENSION_CLASS, 'source', LeadographyIris.platformPred, 'source');
      model.#dimensionEdge(p.pocketId, p.offer, OFFER_DIMENSION_CLASS, 'offer', LeadographyIris.offerIdPred, 'offer');
      model.#dimensionEdge(p.pocketId, p.page, PAGE_DIMENSION_CLASS, 'page', LeadographyIris.landingPageUrlPred, 'page');
      for (const campaignId of p.campaignIds) {
        const campaignIri = GraphModel.campaignIri(campaignId);
        if (!model.#entities.has(campaignIri)) {
          model.#entities.set(campaignIri, {
            'class': LeadographyIris.CampaignClass,
            'iri': campaignIri,
            'label': campaignId,
            'nodeType': 'entity',
            'properties': { 'campaignId': campaignId },
            'recordType': 'campaign_fact'
          });
        }
        model.#edge(p.pocketId, campaignIri, LeadographyIris.campaignIdPred, 'campaign');
      }
    }
    return model;
  }

  merge(subgraph: Protocol.GraphSubgraphType): void {
    for (const n of subgraph.nodes) {
      const node: EntityNode = {
        'class': n.class,
        'iri': n.iri,
        'label': n.label,
        'nodeType': 'entity',
        ...(n.recordType !== undefined ? { 'recordType': n.recordType } : {}),
        ...(n.properties !== undefined ? { 'properties': n.properties } : {})
      };
      this.#entities.set(n.iri, node);
    }
    for (const e of subgraph.edges) {
      this.#edge(e.src, e.dst, e.predicate, e.predicateLabel);
    }
  }

  nodes(pockets: readonly Protocol.GeoSegmentMetricsType[]): readonly GraphModelNode[] {
    const pocketNodes: PocketNode[] = [];
    for (const p of pockets) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || p.geoType === 'none') { continue; }
      pocketNodes.push({
        'count': p.count,
        'iri': p.pocketId,
        'label': `${p.tier} · ${p.geohashCell.slice(0, 6)}`,
        'lat': p.lat,
        'lng': p.lng,
        'nodeType': 'pocket',
        'pocketId': p.pocketId,
        'tier': p.tier
      });
    }
    return [...pocketNodes, ...this.#entities.values()];
  }

  edges(): readonly GraphModelEdge[] {
    const result = Array.from(this.#edges.values());
    return result;
  }

  static campaignIri(campaignId: string): string {
    const result = `${LeadographyIris.CampaignClass}:${encodeURIComponent(campaignId)}`;
    return result;
  }

  #edge(src: string, dst: string, predicate: string, predicateLabel: string): void {
    const key = `${src}|${dst}|${predicate}`;
    if (this.#edges.has(key)) { return; }
    this.#edges.set(key, { 'dst': dst, 'predicate': predicate, 'predicateLabel': predicateLabel, 'src': src });
  }

  #dimensionEdge(
    pocketId: string,
    value: string | null,
    classIri: string,
    dimension: string,
    predicate: string,
    predicateLabel: string
  ): void {
    if (value === null || value.length === 0) { return; }
    const iri = `${classIri}:${encodeURIComponent(value)}`;
    if (!this.#entities.has(iri)) {
      this.#entities.set(iri, {
        'class': classIri,
        'iri': iri,
        'label': value,
        'nodeType': 'entity',
        'properties': { [dimension]: value }
      });
    }
    this.#edge(pocketId, iri, predicate, predicateLabel);
  }
}
