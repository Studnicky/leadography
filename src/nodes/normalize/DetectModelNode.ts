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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'fallback' | 'hit';

export class DetectModelNode extends ScalarNode<NormalizeFlowState, Output> {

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

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();
    const result = this.#adapters.classify({ 'record': state.rawRow });
    state.detectedModel = result.model;

    if (result.passCount === 1) {
      return NodeOutputBuilder.of('hit');
    }

    // passCount === 0 → 'unknown'; passCount > 1 → 'ambiguous'.
    // Both route to the LLM-fallback out-port (§8a REQ-LLM-1); wired at W4-A.
    return NodeOutputBuilder.of('fallback');
  }

}
