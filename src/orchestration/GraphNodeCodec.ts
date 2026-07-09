/**
 * GraphNodeCodec - node resolution and decoding for graph-query traversal.
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { DataFactory } from 'n3';

import type { Protocol } from '../app/worker/protocol.js';
import type { GraphStoreAdapterInterface } from '../graph/types/GraphStoreAdapterInterface.js';

import { EntitySchemaByType } from '../ontology/EntitySchemaByType.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../ontology/LeadographyRegistry.js';
import { GraphTopology } from './GraphTopology.js';

const RECORD_TYPE_PRED = DataFactory.namedNode(LeadographyIris.recordTypePred);
const CLASS_BY_RECORD_TYPE: ReadonlyMap<string, string> = new Map([
  ['campaign_fact', LeadographyIris.CampaignClass],
  ['click_fact',    LeadographyIris.ClickClass],
  ['lead_fact',     LeadographyIris.LeadClass],
  ['postback_fact', LeadographyIris.PostbackClass],
  ['quality_fact',   LeadographyIris.QualityClass],
  ['spend_fact',     LeadographyIris.SpendClass]
]);

export class GraphNodeCodec {
  static async decode(
    iri: string,
    graphStore: GraphStoreAdapterInterface,
    nodeTypeFilter: ReadonlySet<string> | null,
    knownRecordType?: string
  ): Promise<Protocol.GraphNodeType | null> {
    const hub = GraphTopology.matchHub(iri);
    if (hub !== null) {
      if (nodeTypeFilter !== null && !nodeTypeFilter.has(hub.classIri)) {
        return null;
      }
      const value = iri.slice(hub.iriPrefix.length);
      if (hub.recordType !== undefined) {
        return { 'class': hub.classIri, 'iri': iri, 'label': value, 'recordType': hub.recordType };
      }
      return { 'class': hub.classIri, 'iri': iri, 'label': value };
    }

    const dataNode    = DataFactory.namedNode(LeadographyIris.dataGraph);
    const subjectNode = DataFactory.namedNode(iri);

    const recordType = knownRecordType ?? await GraphNodeCodec.resolveRecordType(graphStore, subjectNode);
    if (recordType === null) {
      return nodeTypeFilter === null ? { 'class': 'unknown', 'iri': iri, 'label': GraphTopology.suffix(iri) } : null;
    }

    const resolvedClass = CLASS_BY_RECORD_TYPE.get(recordType);
    if (nodeTypeFilter !== null) {
      if (resolvedClass === undefined) {
        if (!nodeTypeFilter.has('unknown')) {
          return null;
        }
      } else if (!nodeTypeFilter.has(resolvedClass)) {
        return null;
      }
    }

    const result = await graphStore.getTriples({ 'graph': dataNode, 'subject': subjectNode });
    if (!result.success || result.data === null || result.data.length === 0) {
      return nodeTypeFilter === null ? { 'class': 'unknown', 'iri': iri, 'label': GraphTopology.suffix(iri) } : null;
    }

    const quads = result.data as unknown as QuadInterface[];

    if (resolvedClass !== undefined) {
      const schema = EntitySchemaByType.map.get(recordType);
      if (schema !== undefined) {
        const instances = LeadographyRegistry.fromQuads(schema, quads) as unknown as Record<string, unknown>[];
        if (instances.length > 0) {
          const decoded = instances[0]!;
          return {
            'class':      resolvedClass,
            'iri':        iri,
            'label':      GraphTopology.label(recordType, decoded, iri),
            'properties': GraphTopology.properties(decoded),
            'recordType': recordType
          };
        }
      }
    }

    for (const [rt, schema] of EntitySchemaByType.map) {
      const instances = LeadographyRegistry.fromQuads(schema, quads) as unknown as Record<string, unknown>[];
      if (instances.length > 0) {
        const decoded = instances[0]!;
        const fallbackClass = CLASS_BY_RECORD_TYPE.get(rt);
        if (nodeTypeFilter !== null && fallbackClass === undefined) {
          return null;
        }
        if (nodeTypeFilter !== null && fallbackClass !== undefined && !nodeTypeFilter.has(fallbackClass)) {
          return null;
        }
        return {
          'class':      fallbackClass ?? 'unknown',
          'iri':        iri,
          'label':      GraphTopology.label(rt, decoded, iri),
          'properties': GraphTopology.properties(decoded),
          'recordType': rt
        };
      }
    }

    return nodeTypeFilter === null ? { 'class': 'unknown', 'iri': iri, 'label': GraphTopology.suffix(iri) } : null;
  }

  static async resolveRecordType(
    graphStore: GraphStoreAdapterInterface,
    subjectNode: ReturnType<typeof DataFactory.namedNode>
  ): Promise<string | null> {
    const result = await graphStore.getTriples({
      'graph': DataFactory.namedNode(LeadographyIris.dataGraph),
      'predicate': RECORD_TYPE_PRED,
      'subject': subjectNode
    });

    if (!result.success || result.data === null || result.data.length === 0) {
      return null;
    }

    const first = result.data[0];
    return first?.object.termType === 'Literal' ? first.object.value : null;
  }
}
