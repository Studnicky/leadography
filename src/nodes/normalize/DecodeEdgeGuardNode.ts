/**
 * DecodeEdgeGuardNode — per-model decode edge-guard for the `decode-edge-guard`
 * stage (REQ-NORM-1/2).
 *
 * Resolves the adapter identified by `state.detectedModel`, runs its
 * `adapter.decode({ row })` codec, and routes on the outcome:
 *
 *   ok:true  → sets `state.decodeOutcome` + `state.canonicalRecord`; routes
 *              to the `ok` output port.
 *   ok:false → sets `state.decodeOutcome` with the reason; routes to the
 *              `rejected` output port. The bad row is captured as an
 *              inspectable artifact (REQ-DAG-1) — never silently dropped.
 *
 * A null, 'ambiguous', or 'unknown' `detectedModel` also routes to `rejected`
 * since no adapter can be resolved.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'ok' | 'rejected';

export class DecodeEdgeGuardNode extends ScalarNode<NormalizeFlowState, Output> {

  override readonly name = 'decode-edge-guard';
  override readonly outputs: readonly Output[] = ['ok', 'rejected'];

  readonly #adapters: DagServices.AdaptersInterface;

  constructor(adapters: DagServices.AdaptersInterface) {
    super();
    this.#adapters = adapters;
  }

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'ok': { 'type': 'object' },
      'rejected': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();
    const modelId = state.detectedModel;

    if (modelId === null || modelId === 'ambiguous' || modelId === 'unknown') {
      state.decodeOutcome = {
        'ok': false,
        'reason': `Cannot decode: detectedModel is ${modelId ?? 'null'}`
      };
      return NodeOutputBuilder.of('rejected');
    }

    const adapter = this.#adapters.byId({ 'id': modelId });
    if (adapter === undefined) {
      state.decodeOutcome = {
        'ok': false,
        'reason': `No adapter registered for model: ${modelId}`
      };
      return NodeOutputBuilder.of('rejected');
    }

    const outcome = adapter.decode({ 'row': state.rawRow });
    state.decodeOutcome = outcome;

    if (!outcome.ok) {
      return NodeOutputBuilder.of('rejected');
    }

    state.canonicalRecord = outcome.value;
    return NodeOutputBuilder.of('ok');
  }

}
