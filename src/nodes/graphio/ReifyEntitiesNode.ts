/**
 * ReifyEntitiesNode — mints deterministic record IRIs (REQ-ONT-6).
 *
 * iriMint.forRecord() with the canonical record as required-fields;
 * structurally-identical records always produce the same IRI (no edge needed).
 *
 * Vector-cosine coreference (candidate search + CorrelationEntity.assert) is
 * `CorefStage`'s job, run after `EmbedStage` against the complete, already-
 * embedded pool — this node never routes on coref outcome (`ambiguous` and
 * `reified` both feed the same downstream node in `IngestDag`), so it does
 * none of that work itself.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { CampaignEntity } from '../../entities/CampaignEntity.js';
import { ClickEntity } from '../../entities/ClickEntity.js';
import { LeadEntity } from '../../entities/LeadEntity.js';
import { PostbackEntity } from '../../entities/PostbackEntity.js';
import { QualityEntity } from '../../entities/QualityEntity.js';
import { SpendEntity } from '../../entities/SpendEntity.js';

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

type RoutedItemType = ItemType<GraphioRowState>;

export class ReifyEntitiesNode extends MonadicNode<GraphioRowState, Output> {
  readonly name = 'graphio:reify-entities';
  readonly outputs = ['reified', 'ambiguous', 'rejected'] as const;

  readonly #services: DagServices.Interface;

  constructor(services: DagServices.Interface) {
    super();
    this.#services = services;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'ambiguous': { 'type': 'object' },
      'reified': { 'type': 'object' },
      'rejected': { 'type': 'object' }
    };
  }

  static #route(reifiedItems: readonly RoutedItemType[], rejectedItems: readonly RoutedItemType[]): RoutedBatchType<Output, GraphioRowState> {
    const entries: Array<readonly [Output, Batch<GraphioRowState>]> = [];
    if (reifiedItems.length > 0) {
      entries.push(['reified', DagonizerBatch.from(reifiedItems)]);
    }
    if (rejectedItems.length > 0) {
      entries.push(['rejected', DagonizerBatch.from(rejectedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<GraphioRowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, GraphioRowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const reifiedItems: RoutedItemType[] = [];
    const rejectedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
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
        rejectedItems.push(item);
        continue;
      }

      const recordType = typeof canonicalRecord['recordType'] === 'string'
        ? canonicalRecord['recordType']
        : (detectedModel ?? 'unknown');

      const requiredKeys = REQUIRED_KEYS_BY_TYPE.get(recordType) ?? [];
      const requiredFields: Record<string, unknown> = {};
      for (const key of requiredKeys) {
        requiredFields[key] = canonicalRecord[key];
      }

      state.recordIri = this.#services.iriMint.forRecord({
        'recordType': recordType,
        'requiredFields': requiredFields,
        'sourceLocator': { 'sourceFileId': fileId, 'sourceRowNumber': rowIndex }
      });
      reifiedItems.push(item);
    }

    return ReifyEntitiesNode.#route(reifiedItems, rejectedItems);
  }
}
