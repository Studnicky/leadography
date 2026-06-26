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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'done';

export class SeedRowNode extends ScalarNode<NormalizeFlowState, Output> {

  override readonly name = 'seed-row';
  override readonly outputs: readonly Output[] = ['done'];

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    const schema: Record<Output, { 'type': 'object' }> = { 'done': { 'type': 'object' } };
    return schema;
  }

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();
    const item = state.getMetadata('currentItem');
    const index = state.getMetadata('itemIndex');
    state.rawRow = (item !== null && typeof item === 'object')
      ? item as Record<string, string | undefined>
      : {};
    state.rowIndex = typeof index === 'number' ? index : 0;
    return NodeOutputBuilder.of('done');
  }

}
