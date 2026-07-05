/**
 * SeedRowNode — pre-phase bridge for the `normalize-record` scatter body DAG.
 *
 * Dagonizer scatter places the current item into child state metadata (private
 * `#metadata` field) under `'currentItem'` and the item index under
 * `'itemIndex'`. Direct property assignment via the `inputs` mapping cannot
 * reach private metadata. This pre-phase node reads both keys via
 * `state.getMetadata(...)` and copies them to the public `rawRow` and
 * `rowIndex` fields that the downstream detection and normalize nodes expect.
 *
 * Runs as `phase: 'pre'` on the `normalize-record` DAG — executes before the
 * main entrypoint (`detect-model`) on every invocation.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'done';

type RoutedItemType = ItemType<NormalizeFlowState>;

export class SeedRowNode extends MonadicNode<NormalizeFlowState, Output> {

  override readonly name = 'seed-row';
  override readonly outputs: readonly Output[] = ['done'];

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    const schema: Record<Output, { 'type': 'object' }> = { 'done': { 'type': 'object' } };
    return schema;
  }

  static #route(doneItems: readonly RoutedItemType[]): RoutedBatchType<Output, NormalizeFlowState> {
    return doneItems.length > 0
      ? RoutedBatchBuilder.of('done', DagonizerBatch.from(doneItems))
      : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, NormalizeFlowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const doneItems: RoutedItemType[] = [];
    for (const item of batch) {
      const state = item.state;
      const currentItem = state.getMetadata('currentItem');
      const index = state.getMetadata('itemIndex');
      state.rawRow = (currentItem !== null && typeof currentItem === 'object')
        ? currentItem as Record<string, string | undefined>
        : {};
      state.rowIndex = typeof index === 'number' ? index : 0;
      doneItems.push(item);
    }
    return SeedRowNode.#route(doneItems);
  }

}
