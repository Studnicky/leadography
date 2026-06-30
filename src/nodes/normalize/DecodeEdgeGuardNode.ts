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
 * UTC normalisation (REQ-NORM-UTC): after a successful decode, if
 * `canonicalRecord.occurredAtUtc` is absent or null, `OccurredAtUtc.set`
 * derives it from `canonicalRecord.occurredAt` via `new Date().toISOString()`.
 * This runs for every successfully-decoded record, independent of
 * geo/timezone enrichment, so `occurredAtUtcPred` quads are emitted by both
 * the inline graphio path (`ProjectQuadsNode`) and `ReifyStage`.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

type Output = 'ok' | 'rejected';

// ── UTC normalisation ─────────────────────────────────────────────────────────

/**
 * Populate `canonical.occurredAtUtc` from `canonical.occurredAt` when the
 * field is absent or null. Derives an unambiguous UTC ISO-8601 string via
 * `new Date(v).toISOString()`, which handles all date/time formats emitted by
 * the generator suite (iso_datetime_z, iso_date, sql, us_slash, iso_offset).
 * A direct numeric epoch (number) is also accepted. If the value cannot be
 * parsed to a finite epoch, `occurredAtUtc` is left unchanged.
 *
 * Runs for every successfully-decoded record before any downstream node
 * (ProjectQuadsNode, enrich-chain, ReifyStage) consumes the canonical record.
 */
class OccurredAtUtc {
  static set(canonical: Record<string, unknown>): void {
    const existing = canonical['occurredAtUtc'];
    if (typeof existing === 'string' && existing.length > 0) {
      return;
    }

    const v = canonical['occurredAt'];
    let epochMs: number | null = null;

    if (typeof v === 'number' && Number.isFinite(v)) {
      epochMs = v;
    } else if (typeof v === 'string' && v.length > 0) {
      const ms = new Date(v).getTime();
      if (Number.isFinite(ms)) {
        epochMs = ms;
      }
    }

    if (epochMs !== null) {
      canonical['occurredAtUtc'] = new Date(epochMs).toISOString();
    }
  }
}

// ── Node ──────────────────────────────────────────────────────────────────────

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
    OccurredAtUtc.set(state.canonicalRecord);
    return NodeOutputBuilder.of('ok');
  }

}
