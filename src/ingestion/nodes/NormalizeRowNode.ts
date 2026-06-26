import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { RowState } from '../state/RowState.js';

type Output = 'normalized' | 'unrecognized';

export class NormalizeRowNode extends ScalarNode<RowState, Output> {
  public readonly name = 'row:normalize';
  public readonly outputs = ['normalized', 'unrecognized'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'normalized': { 'type': 'object' },
      'unrecognized': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: RowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();
    const { platformName, rawRow } = state.input;

    // This is a simplified normalizer. A real system would use schemas.
    if (platformName === 'meta') {
      state.output.normalizedEntity = {
        'entityType': 'MetaAdData',
        'metrics': rawRow
      };
      return NodeOutputBuilder.of('normalized');
    }

    if (platformName === 'google') {
      state.output.normalizedEntity = {
        'entityType': 'GoogleAdData',
        'metrics': rawRow
      };
      return NodeOutputBuilder.of('normalized');
    }

    if (platformName === 'everflow') {
      state.output.normalizedEntity = {
        'entityType': 'EverflowData',
        'metrics': rawRow
      };
      return NodeOutputBuilder.of('normalized');
    }

    if (platformName === 'taboola') {
      state.output.normalizedEntity = {
        'entityType': 'TaboolaData',
        'metrics': rawRow
      };
      return NodeOutputBuilder.of('normalized');
    }

    state.output.error = `Unrecognized platform: ${platformName}`;
    return NodeOutputBuilder.of('unrecognized');
  }
}
