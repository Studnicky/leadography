/**
 * GraphTopology - graph labeling, filtering, and node codec helpers.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';

export type HubSpecType = {
  'classIri': string;
  'iriPrefix': string;
  'predicate': string;
  'predicateLabel': string;
  'recordType'?: string;
};

export type GraphRecordFilterType = {
  'allowedRecordIris': ReadonlySet<string> | null;
};

export type DiscoveredEdgeType = {
  'dst': string;
  'predicate': string;
  'src': string;
};

const OFFER_DIMENSION_CLASS = 'urn:leadography:dimension:offer' as const;
export const OWL_SAME_AS = `${LeadographyIris.OWL}sameAs` as const;
export const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;

const DIMENSION_HUBS: readonly HubSpecType[] = [
  {
    'classIri':       LeadographyIris.CampaignClass,
    'iriPrefix':      `${LeadographyIris.CampaignClass}:`,
    'predicate':      LeadographyIris.campaignIdPred,
    'predicateLabel': 'campaign',
    'recordType':     'campaign_fact'
  },
  {
    'classIri':       OFFER_DIMENSION_CLASS,
    'iriPrefix':      `${OFFER_DIMENSION_CLASS}:`,
    'predicate':      LeadographyIris.offerIdPred,
    'predicateLabel': 'offer'
  }
];

const DIMENSION_HUB_BY_PREDICATE: ReadonlyMap<string, HubSpecType> = new Map(
  DIMENSION_HUBS.map((spec) => { return [spec.predicate, spec]; })
);

const IDENTITY_KEY_PREDICATES: ReadonlySet<string> = new Set([
  LeadographyIris.clickIdPred,
  LeadographyIris.fbclidPred,
  LeadographyIris.gclidPred,
  LeadographyIris.leadIdPred,
  LeadographyIris.msclkidPred,
  LeadographyIris.transactionIdPred,
  LeadographyIris.ttclidPred
]);

const PREDICATE_LABEL: ReadonlyMap<string, string> = new Map([
  [LeadographyIris.campaignIdPred,    'campaign'],
  [LeadographyIris.clickIdPred,       'click'],
  [LeadographyIris.fbclidPred,        'fbclid'],
  [LeadographyIris.gclidPred,         'gclid'],
  [LeadographyIris.leadIdPred,        'lead'],
  [LeadographyIris.msclkidPred,       'msclkid'],
  [LeadographyIris.offerIdPred,       'offer'],
  [LeadographyIris.transactionIdPred, 'transaction'],
  [LeadographyIris.ttclidPred,        'ttclid'],
  [OWL_SAME_AS,                       'identity'],
  [PROV_WAS_DERIVED_FROM,             'derivedFrom']
]);

export class GraphTopology {
  static suffix(iri: string): string {
    const idx = iri.lastIndexOf(':');
    return idx >= 0 ? iri.slice(idx + 1) : iri;
  }

  static matchHub(iri: string): HubSpecType | null {
    for (const spec of DIMENSION_HUBS) {
      if (iri.startsWith(spec.iriPrefix)) {
        return spec;
      }
    }
    return null;
  }

  static label(recordType: string, decoded: Record<string, unknown>, entityIri: string): string {
    const str = (v: unknown): string | null => {
      if (typeof v === 'string' && v.length > 0) { return v; }
      return null;
    };

    if (recordType === 'click_fact') { return str(decoded['clickId']) ?? GraphTopology.suffix(entityIri); }
    if (recordType === 'lead_fact') {
      return str(decoded['email']) ?? str(decoded['phone']) ?? str(decoded['leadId']) ?? GraphTopology.suffix(entityIri);
    }
    if (recordType === 'postback_fact') { return str(decoded['transactionId']) ?? GraphTopology.suffix(entityIri); }
    if (recordType === 'spend_fact') { return str(decoded['campaignId']) ?? GraphTopology.suffix(entityIri); }
    if (recordType === 'campaign_fact') { return str(decoded['campaignId']) ?? GraphTopology.suffix(entityIri); }
    return GraphTopology.suffix(entityIri);
  }

  static properties(decoded: Record<string, unknown>): Record<string, null | number | string> {
    const out: Record<string, null | number | string> = {};
    for (const [k, v] of Object.entries(decoded)) {
      if (v === null || typeof v === 'string' || typeof v === 'number') {
        out[k] = v;
      }
    }
    return out;
  }

  static predicateAllowed(
    predicate: string,
    edgeFilter: Protocol.GraphQueryMsgType['edgeFilter']
  ): boolean {
    if (edgeFilter === undefined) { return true; }
    const { excludePredicates, predicates } = edgeFilter;
    if (predicates !== undefined && !predicates.includes(predicate)) { return false; }
    if (excludePredicates?.includes(predicate) === true) { return false; }
    return true;
  }

  static recordAllowed(iri: string, recordFilter: GraphRecordFilterType): boolean {
    return recordFilter.allowedRecordIris === null || recordFilter.allowedRecordIris.has(iri);
  }

  static edgeWithinRecordFilter(edge: DiscoveredEdgeType, recordFilter: GraphRecordFilterType): boolean {
    return GraphTopology.matchHub(edge.dst) !== null || GraphTopology.recordAllowed(edge.dst, recordFilter);
  }

  static edgesWithinReturnedNodes(
    edges: readonly Protocol.GraphEdgeType[],
    nodes: readonly Protocol.GraphNodeType[]
  ): Protocol.GraphEdgeType[] {
    const returned = new Set(nodes.map((node) => { const result = node.iri;
      return result; }));
    return edges.filter((edge) => { return returned.has(edge.src) && returned.has(edge.dst); });
  }

  static predicateLabel(predicate: string): string {
    return PREDICATE_LABEL.get(predicate) ?? GraphTopology.suffix(predicate);
  }

  static identityKeyPredicates(): ReadonlySet<string> {
    const result = IDENTITY_KEY_PREDICATES;
    return result;
  }

  static dimensionHubByPredicate(): ReadonlyMap<string, HubSpecType> {
    const result = DIMENSION_HUB_BY_PREDICATE;
    return result;
  }
}
