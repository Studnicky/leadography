/**
 * ValidatePostEnrichNode — re-validates the canonical record after enrichment.
 *
 * Enrichment (EnrichGeoNode, EnrichLocalTimeNode, etc.) writes values back to
 * canonicalRecord. This guard catches any invalid enriched values before they
 * reach project-enrichment or score-record, routing them to reject-terminal.
 *
 * Uses the non-throwing LeadographyRegistry.validate() — no try/catch.
 *
 * @module
 */
import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { NormalizeFlowState } from './NormalizeFlowState.js';

import { EntitySchemaByType } from '../../ontology/EntitySchemaByType.js';
import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';
import { routeTwoWayBatch } from '../shared/RouteTwoWayBatch.js';

type Output = 'ok' | 'rejected';

type RoutedItemType = ItemType<NormalizeFlowState>;

export class ValidatePostEnrichNode extends MonadicNode<NormalizeFlowState, Output> {

  override readonly name = 'validate-post-enrich';
  override readonly outputs: readonly Output[] = ['ok', 'rejected'];

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'ok': { 'type': 'object' },
      'rejected': { 'type': 'object' }
    };
  }

  async execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, NormalizeFlowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const okItems: RoutedItemType[] = [];
    const rejectedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const canonical = state.canonicalRecord;
      if (canonical === null) {
        okItems.push(item);
        continue;
      }

      const recordType = typeof canonical['recordType'] === 'string' ? canonical['recordType'] : null;
      const schema = recordType !== null ? EntitySchemaByType.map.get(recordType) : undefined;
      if (schema === undefined) {
        okItems.push(item);
        continue;
      }

      const errors = LeadographyRegistry.validate(schema, canonical);
      if (errors.ok) {
        okItems.push(item);
        continue;
      }

      const reason = errors.items
        .map((e) => { const result = `${e.path.length > 0 ? `${e.path}: ` : ''}${e.message}`; return result; })
        .join('; ');
      const rejectReason = `schema validation failed at enrich: ${reason}`;
      state.decodeOutcome = { 'ok': false, 'reason': rejectReason };
      state.rejects.push({
        'detectedModel': state.detectedModel,
        'fileId': state.fileId,
        'rawRow': state.rawRow,
        'reason': rejectReason,
        'rowIndex': state.rowIndex,
        'stage': 'enrich',
        'timestamp': Date.now()
      });
      rejectedItems.push(item);
    }

    return routeTwoWayBatch([
      ['ok', okItems],
      ['rejected', rejectedItems]
    ]);
  }
}
