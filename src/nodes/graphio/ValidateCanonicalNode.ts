/**
 * ValidateCanonicalNode — SHACL-validates the projected canonical quads.
 *
 * Uses LeadographyRegistry.toShacl() / validateWithShacl() to verify the
 * quads in state conform to the canonical entity schemas. Violations route
 * to 'rejected' with a captured RejectCapture; conforms routes to 'valid'.
 * A non-conforming row is never silently dropped (REQ-DAG-1).
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { GraphioRowState } from './GraphioRowState.js';

import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';

type Output = 'rejected' | 'valid';

type RoutedItemType = ItemType<GraphioRowState>;

export class ValidateCanonicalNode extends MonadicNode<GraphioRowState, Output> {
  readonly name = 'graphio:validate-canonical';
  readonly outputs = ['valid', 'rejected'] as const;

  constructor(_services: unknown) {
    super();
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'rejected': { 'type': 'object' },
      'valid': { 'type': 'object' }
    };
  }

  static #route(validItems: readonly RoutedItemType[], rejectedItems: readonly RoutedItemType[]): RoutedBatchType<Output, GraphioRowState> {
    const entries: Array<readonly [Output, Batch<GraphioRowState>]> = [];
    if (validItems.length > 0) {
      entries.push(['valid', DagonizerBatch.from(validItems)]);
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

    const shapes = LeadographyRegistry.toShacl();
    const validItems: RoutedItemType[] = [];
    const rejectedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      if (state.quads.length === 0) {
        validItems.push(item);
        continue;
      }

      const report = LeadographyRegistry.validateWithShacl(shapes, state.quads);
      if (report.conforms) {
        validItems.push(item);
        continue;
      }

      const parts: string[] = [];
      const resultsLen = report.results.length;
      for (let i = 0; i < resultsLen; i++) {
        const r = report.results[i];
        if (r !== undefined) { parts.push(r.resultMessage); }
      }
      const reason = parts.join('; ');
      state.rejects.push({
        'detectedModel': state.detectedModel,
        'fileId': state.fileId,
        'rawRow': state.rawRow,
        'reason': `SHACL violation: ${reason}`,
        'rowIndex': state.rowIndex,
        'stage': 'validate-canonical',
        'timestamp': Date.now()
      });
      rejectedItems.push(item);
    }

    return ValidateCanonicalNode.#route(validItems, rejectedItems);
  }
}
