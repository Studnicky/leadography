/**
 * DetectModelNode — coin-sort classification for the `detect-model` stage.
 *
 * Classifies a parsed row against all 12 vendor detection schemas via
 * `DagServices.adapters.classify`. Routes the row to the `hit` output when
 * exactly one adapter matches (`passCount === 1`). Routes to the `fallback`
 * output when the result is `ambiguous` (`passCount > 1`) or `unknown`
 * (`passCount === 0`). The `fallback` port is the documented LLM-fallback
 * out-port: wired at W4-A per §8a REQ-LLM-1.
 *
 * Side-effect: sets `state.detectedModel` to the adapter id, `'ambiguous'`, or
 * `'unknown'` before routing.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'fallback' | 'hit';

type RoutedItemType = ItemType<NormalizeFlowState>;

export class DetectModelNode extends MonadicNode<NormalizeFlowState, Output> {

  override readonly name = 'detect-model';
  override readonly outputs: readonly Output[] = ['fallback', 'hit'];

  readonly #adapters: DagServices.AdaptersInterface;

  constructor(adapters: DagServices.AdaptersInterface) {
    super();
    this.#adapters = adapters;
  }

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'fallback': { 'type': 'object' },
      'hit': { 'type': 'object' }
    };
  }

  static #route(hitItems: readonly RoutedItemType[], fallbackItems: readonly RoutedItemType[]): RoutedBatchType<Output, NormalizeFlowState> {
    const entries: Array<readonly [Output, Batch<NormalizeFlowState>]> = [];
    if (hitItems.length > 0) {
      entries.push(['hit', DagonizerBatch.from(hitItems)]);
    }
    if (fallbackItems.length > 0) {
      entries.push(['fallback', DagonizerBatch.from(fallbackItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, NormalizeFlowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const hitItems: RoutedItemType[] = [];
    const fallbackItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const result = this.#adapters.classify({ 'record': state.rawRow });
      state.detectedModel = result.model;
      if (result.passCount === 1) {
        hitItems.push(item);
      } else {
        fallbackItems.push(item);
      }
    }

    return DetectModelNode.#route(hitItems, fallbackItems);
  }

}
