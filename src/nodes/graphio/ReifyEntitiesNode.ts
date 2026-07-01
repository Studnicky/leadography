/**
 * ReifyEntitiesNode — mints deterministic record IRIs and asserts reified
 * owl:sameAs edges for vector-similar entities (REQ-LLM-9, REQ-ONT-6).
 *
 * PRIMARY: iriMint.forRecord() with the canonical record as required-fields;
 * structurally-identical records always produce the same IRI (no edge needed).
 *
 * SECONDARY: EntityCandidateIndex cosine candidates → CorrelationEntity.assert
 * with Admiralty annotations. Threshold bands from DagServices.config:
 *   score ≥ corefAutoThreshold → auto owl:sameAs (written to identity + provenance graph)
 *   score ∈ [corefAmbiguousMin, corefAutoThreshold) → route 'ambiguous' (LLM disambiguation)
 *   score < corefAmbiguousMin → no link
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RdfTripleType } from '../../graph/types/RdfTripleType.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { CampaignEntity } from '../../entities/CampaignEntity.js';
import { ClickEntity } from '../../entities/ClickEntity.js';
import { LeadEntity } from '../../entities/LeadEntity.js';
import { PostbackEntity } from '../../entities/PostbackEntity.js';
import { QualityEntity } from '../../entities/QualityEntity.js';
import { SpendEntity } from '../../entities/SpendEntity.js';
import { CorrelationEntity } from '../../semantic/CorrelationEntity.js';
import { EmbeddingText } from '../../semantic/EmbeddingText.js';
import { EntityCandidateIndex } from '../../semantic/EntityCandidateIndex.js';

type Output = 'ambiguous' | 'rejected' | 'reified';

type EntitySchema = Record<string, unknown> & { '$id': string };

const SCHEMA_BY_TYPE: ReadonlyMap<string, EntitySchema> = new Map<string, EntitySchema>([
  ['campaign_fact', CampaignEntity.Schema],
  ['click_fact', ClickEntity.Schema],
  ['lead_fact', LeadEntity.Schema],
  ['postback_fact', PostbackEntity.Schema],
  ['quality_fact', QualityEntity.Schema],
  ['spend_fact', SpendEntity.Schema]
]);

function collectRequiredKeys(schema: EntitySchema): string[] {
  const keys: string[] = [];
  const allOf = schema['allOf'];
  if (Array.isArray(allOf)) {
    for (const block of allOf) {
      if (typeof block === 'object' && block !== null) {
        const blockRequired = (block as Record<string, unknown>)['required'];
        if (Array.isArray(blockRequired)) {
          for (const k of blockRequired) {
            if (typeof k === 'string') {
              keys.push(k);
            }
          }
        }
      }
    }
  }
  const topRequired = schema['required'];
  if (Array.isArray(topRequired)) {
    for (const k of topRequired) {
      if (typeof k === 'string') {
        keys.push(k);
      }
    }
  }
  return keys;
}

const REQUIRED_KEYS_BY_TYPE: ReadonlyMap<string, readonly string[]> = new Map(
  Array.from(SCHEMA_BY_TYPE.entries()).map(([rt, schema]) => {
    return [rt, collectRequiredKeys(schema)] as const;
  })
);

export class ReifyEntitiesNode extends ScalarNode<GraphioRowState, Output> {
  readonly name = 'graphio:reify-entities';
  readonly outputs = ['reified', 'ambiguous', 'rejected'] as const;

  readonly #candidateIndex: EntityCandidateIndex;
  readonly #services: DagServices.Interface;

  constructor(services: DagServices.Interface) {
    super();
    this.#services = services;
    this.#candidateIndex = new EntityCandidateIndex(services.embedder, services.vecStore);
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'ambiguous': { 'type': 'object' },
      'reified': { 'type': 'object' },
      'rejected': { 'type': 'object' }
    };
  }

  #quadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
    const result: RdfTripleType[] = [];
    const len = quads.length;
    for (let i = 0; i < len; i++) {
      const q = quads[i];
      if (q === undefined) { continue; }
      const { graph, object, predicate, subject } = q;
      if (graph.termType === 'NamedNode') {
        result.push({ 'graph': graph, 'object': object, 'predicate': predicate, 'subject': subject });
      } else {
        result.push({ 'object': object, 'predicate': predicate, 'subject': subject });
      }
    }
    return result;
  }

  async #writeQuads(quads: readonly QuadInterface[]): Promise<void> {
    const triples = this.#quadsToTriples(quads);
    await this.#services.graphStore.addTriples(triples);
  }

  #buildEmbRecord(rec: Record<string, unknown>): EmbeddingText.CanonicalRecordType {
    const recordType = typeof rec['recordType'] === 'string' ? rec['recordType'] : 'unknown';
    return {
      'campaignName': typeof rec['campaignName'] === 'string' ? rec['campaignName'] : null,
      'city': typeof rec['city'] === 'string' ? rec['city'] : null,
      'country': typeof rec['country'] === 'string' ? rec['country'] : null,
      'device': typeof rec['device'] === 'string' ? rec['device'] : null,
      'localHour': typeof rec['localHour'] === 'number' ? rec['localHour'] : null,
      'payout': typeof rec['payout'] === 'number' ? rec['payout'] : null,
      'platform': typeof rec['platform'] === 'string' ? rec['platform'] : null,
      'qualityStatus': typeof rec['qualityStatus'] === 'string' ? rec['qualityStatus'] : null,
      'recordType': recordType,
      'region': typeof rec['region'] === 'string' ? rec['region'] : null,
      'revenue': typeof rec['revenue'] === 'number' ? rec['revenue'] : null,
      'spend': typeof rec['spend'] === 'number' ? rec['spend'] : null,
      'status': typeof rec['status'] === 'string' ? rec['status'] : null
    };
  }

  protected async executeOne(
    state: GraphioRowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord, detectedModel, fileId, rawRow, rowIndex } = state;

    if (canonicalRecord === null) {
      state.rejects.push({
        'detectedModel': detectedModel,
        'fileId': fileId,
        'rawRow': rawRow,
        'reason': 'canonicalRecord absent at reify stage',
        'rowIndex': rowIndex,
        'stage': 'reify',
        'timestamp': Date.now()
      });
      return NodeOutputBuilder.of('rejected');
    }

    // PRIMARY: deterministic IRI
    const recordType = typeof canonicalRecord['recordType'] === 'string'
      ? canonicalRecord['recordType']
      : (detectedModel ?? 'unknown');

    const requiredKeys = REQUIRED_KEYS_BY_TYPE.get(recordType) ?? [];
    const requiredFields: Record<string, unknown> = {};
    for (const key of requiredKeys) {
      requiredFields[key] = canonicalRecord[key];
    }

    try {
      state.recordIri = this.#services.iriMint.forRecord({
        'recordType': recordType,
        'requiredFields': requiredFields,
        'sourceLocator': { 'sourceFileId': fileId, 'sourceRowNumber': rowIndex }
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      state.rejects.push({
        'detectedModel': detectedModel,
        'fileId': fileId,
        'rawRow': rawRow,
        'reason': `IRI minting failed in graphio reify: ${message}`,
        'rowIndex': rowIndex,
        'stage': 'reify',
        'timestamp': Date.now()
      });
      return NodeOutputBuilder.of('rejected');
    }

    // SECONDARY: vector cosine candidates for alias linking
    try {
      await this.#candidateIndex.connect();
      const embText = EmbeddingText.render({ 'record': this.#buildEmbRecord(canonicalRecord) });
      const candidates = await this.#candidateIndex.findCandidates(embText, 5);
      const { corefAmbiguousMin, corefAutoThreshold } = this.#services.config;

      const candidatesLen = candidates.length;
      for (let i = 0; i < candidatesLen; i++) {
        const cand = candidates[i];
        if (cand === undefined || cand.iri === state.recordIri) { continue; }

        if (cand.score >= corefAutoThreshold) {
          const result = CorrelationEntity.assert({
            'confidence': cand.score,
            'confirmingSourceCount': 1,
            'credibility': 'B',
            'generatedAtIso': new Date().toISOString(),
            'matchStrategy': 'vector-cosine',
            'predicate': 'sameAs',
            'reliability': '2',
            'subjectIri': state.recordIri,
            'targetIri': cand.iri
          });
          await this.#writeQuads(result.correlationQuads);
          await this.#writeQuads(result.provenanceQuads);
        } else if (cand.score >= corefAmbiguousMin) {
          return NodeOutputBuilder.of('ambiguous');
        }
      }
    } catch {
      // vecStore not ready or empty — secondary silently skipped
    }

    return NodeOutputBuilder.of('reified');
  }
}
