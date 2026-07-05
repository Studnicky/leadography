/**
 * DecodeEdgeGuardNode — per-model decode edge-guard for the `decode-edge-guard`
 * stage (REQ-NORM-1/2).
 *
 * Resolves the adapter identified by `state.detectedModel`, runs its
 * `adapter.decode({ row })` codec, and routes on the outcome:
 *
 *   ok:true  → normalise via junk→null + default-fill + validate (non-throwing);
 *              on validation success sets `state.canonicalRecord` and routes to
 *              the `ok` output port. On validation failure routes to `rejected`
 *              (load-stage reject — captured in dead-letter, never silently dropped).
 *   ok:false → sets `state.decodeOutcome` with the reason; routes to the
 *              `rejected` output port.
 *
 * A null, 'ambiguous', or 'unknown' `detectedModel` also routes to `rejected`
 * since no adapter can be resolved.
 *
 * Normalisation pipeline (REQ-NORM-1):
 *   1. `JunkNull.apply` — junk strings → null (in-place on adapter output).
 *   2. `EntityDefaults.fill` — absent optional properties → null so `toQuads`
 *      receives no `undefined` values for declared schema fields.
 *   3. `LeadographyRegistry.validate(schema, record)` — non-throwing; returns
 *      `ValidationErrors` with `.ok` boolean. Invalid records route to `rejected`.
 *   4. `OccurredAtUtc.set` — derives `occurredAtUtc` from `occurredAt` (UTC ISO-8601).
 *
 * UTC normalisation (REQ-NORM-UTC): after a successful decode+validate, if
 * `canonicalRecord.occurredAtUtc` is absent or null, `OccurredAtUtc.set`
 * derives it from `canonicalRecord.occurredAt` via `new Date().toISOString()`.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

import { EntityDefaults } from '../../ontology/EntityDefaults.js';
import { EntitySchemaByType } from '../../ontology/EntitySchemaByType.js';
import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';
import { JunkNull } from './JunkNull.js';

type Output = 'ok' | 'rejected';

type RoutedItemType = ItemType<NormalizeFlowState>;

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

export class DecodeEdgeGuardNode extends MonadicNode<NormalizeFlowState, Output> {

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

  static #route(okItems: readonly RoutedItemType[], rejectedItems: readonly RoutedItemType[]): RoutedBatchType<Output, NormalizeFlowState> {
    const entries: Array<readonly [Output, Batch<NormalizeFlowState>]> = [];
    if (okItems.length > 0) {
      entries.push(['ok', DagonizerBatch.from(okItems)]);
    }
    if (rejectedItems.length > 0) {
      entries.push(['rejected', DagonizerBatch.from(rejectedItems)]);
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

    const okItems: RoutedItemType[] = [];
    const rejectedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const modelId = state.detectedModel;

      if (modelId === null || modelId === 'ambiguous' || modelId === 'unknown') {
        state.decodeOutcome = {
          'ok': false,
          'reason': `Cannot decode: detectedModel is ${modelId ?? 'null'}`
        };
        rejectedItems.push(item);
        continue;
      }

      const adapter = this.#adapters.byId({ 'id': modelId });
      if (adapter === undefined) {
        state.decodeOutcome = {
          'ok': false,
          'reason': `No adapter registered for model: ${modelId}`
        };
        rejectedItems.push(item);
        continue;
      }

      const outcome = adapter.decode({ 'row': state.rawRow });
      state.decodeOutcome = outcome;

      if (!outcome.ok) {
        rejectedItems.push(item);
        continue;
      }

      const record = outcome.value;
      JunkNull.apply(record);
      const recordType = typeof record['recordType'] === 'string' ? record['recordType'] : null;
      const schema = recordType !== null ? EntitySchemaByType.map.get(recordType) : undefined;

      if (schema !== undefined) {
        EntityDefaults.fill(schema, record);
        const validationErrors = LeadographyRegistry.validate(schema, record);
        if (!validationErrors.ok) {
          const reason = validationErrors.items
            .map((e) => { const result = `${e.path.length > 0 ? `${e.path}: ` : ''}${e.message}`; return result; })
            .join('; ');
          const rejectReason = `schema validation failed at load: ${reason}`;
          state.decodeOutcome = { 'ok': false, 'reason': rejectReason };
          state.rejects.push({
            'detectedModel': state.detectedModel,
            'fileId': state.fileId,
            'rawRow': state.rawRow,
            'reason': rejectReason,
            'rowIndex': state.rowIndex,
            'stage': 'decode',
            'timestamp': Date.now()
          });
          rejectedItems.push(item);
          continue;
        }
      }

      state.canonicalRecord = record;
      OccurredAtUtc.set(state.canonicalRecord);
      state.canonicalRecord['sourceFileId'] = state.fileId;
      state.canonicalRecord['sourceRowNumber'] = state.rowIndex;
      okItems.push(item);
    }

    return DecodeEdgeGuardNode.#route(okItems, rejectedItems);
  }

}
