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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

import { JunkNull } from '../../entities/JunkNull.js';
import { EntityDefaults } from '../../ontology/EntityDefaults.js';
import { EntitySchemaByType } from '../../ontology/EntitySchemaByType.js';
import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';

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

    const record = outcome.value;

    // ── Step 1: junk strings → null ───────────────────────────────────────────
    JunkNull.apply(record);

    // ── Step 2: absent optional schema properties → null ─────────────────────
    // Needed so `toQuads` at reify never sees `undefined` for a declared property.
    const recordType = typeof record['recordType'] === 'string' ? record['recordType'] : null;
    const schema = recordType !== null ? EntitySchemaByType.map.get(recordType) : undefined;

    if (schema !== undefined) {
      EntityDefaults.fill(schema, record);

      // ── Step 3: non-throwing schema validation ───────────────────────────
      const validationErrors = LeadographyRegistry.validate(schema, record);
      if (!validationErrors.ok) {
        const reason = validationErrors.items
          .map((e) => { const result = `${e.path ? `${e.path  }: ` : ''}${e.message}`; return result; })
          .join('; ');
        const rejectReason = `schema validation failed at load: ${reason}`;
        state.decodeOutcome = { 'ok': false, 'reason': rejectReason };
        // Push to state.rejects so the dead-letter graph captures load-stage
        // validation failures (REQ-DAG-1 — never silently drop data).
        state.rejects.push({
          'detectedModel': state.detectedModel,
          'fileId': state.fileId,
          'rawRow': state.rawRow,
          'reason': rejectReason,
          'rowIndex': state.rowIndex,
          'stage': 'decode',
          'timestamp': Date.now()
        });
        return NodeOutputBuilder.of('rejected');
      }
    }

    state.canonicalRecord = record;

    // ── Step 4: UTC normalisation ────────────────────────────────────────────
    OccurredAtUtc.set(state.canonicalRecord);

    // ── Step 5: pipeline source locator stamp ────────────────────────────────
    // Adapters always emit sourceFileId/sourceRowNumber as null. Stamp the
    // pipeline-level locators here so downstream IRI minting can produce a
    // per-row unique identifier (sourceFileId + sourceRowNumber uniquely locate
    // the raw row per SourceBlock docs). Both fields are nullable in the schema,
    // so overwriting null with non-null values is valid.
    state.canonicalRecord['sourceFileId'] = state.fileId;
    state.canonicalRecord['sourceRowNumber'] = state.rowIndex;

    return NodeOutputBuilder.of('ok');
  }

}
