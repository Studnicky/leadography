/**
 * CurrencyNode — money string normalisation and ISO-4217 currency detection.
 *
 * Scans the canonical record for known money fields (`spend`, `payout`,
 * `revenue`) whose values are raw strings from the vendor export. For each
 * such field the node:
 *
 *   1. Parses the string to a JS number via `DagServices.time.parseNumber`
 *      (handles EN / DE / FR locale formats and currency symbols).
 *   2. Detects the ISO-4217 currency code from any symbol embedded in the
 *      raw string via `CurrencyCode.detect`.
 *   3. Writes the numeric value back to `canonicalRecord` and records
 *      `derived` provenance — the number was computed from the source string.
 *
 * Fields that are already numbers or that cannot be parsed remain unchanged.
 * The detected currency code is recorded in `enrichment.provenance` under the
 * key `currencyCode.<field>` when resolved. Unresolvable fields are never
 * invented (REQ-PROV-3).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RowEnrichState } from './RowEnrichState.js';

import { CurrencyCode } from '../../time/CurrencyCode.js';

// ── Output ports ─────────────────────────────────────────────────────────────

type Output = 'normalized' | 'skipped';

// ── Money field names across canonical entity types ───────────────────────────

const MONEY_FIELDS = ['payout', 'revenue', 'spend'] as const;

type MoneyField = typeof MONEY_FIELDS[number];

// ── Node ─────────────────────────────────────────────────────────────────────

export class CurrencyNode extends ScalarNode<RowEnrichState, Output> {
  public readonly name = 'currency-normalize';
  public readonly outputs = ['normalized', 'skipped'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'normalized': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  public constructor(private readonly time: DagServices.TimeServiceInterface) {
    super();
  }

  protected override executeOne(
    state: RowEnrichState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord } = state.row;
    if (canonicalRecord === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const enrichment = state.row.enrichment ?? {
      'country': null,
      'geohash': null,
      'lat': null,
      'lng': null,
      'localHour': null,
      'provenance': {},
      'timezone': null,
      'utcOffset': null,
      'weekday': null
    };

    let anyNormalized = false;

    for (const field of MONEY_FIELDS as readonly MoneyField[]) {
      const raw = canonicalRecord[field];
      if (typeof raw !== 'string') {
        // Already a number (decoded by adapter) or null — skip
        continue;
      }

      const parsed = this.time.parseNumber({ 'raw': raw });
      if (parsed === null) {
        continue;
      }

      // Update the canonical record with the normalised numeric value
      canonicalRecord[field] = parsed;

      enrichment.provenance[`amount.${field}`] = {
        'agent': 'currency-normalize',
        'provenanceType': 'derived'
      };

      // Detect ISO-4217 currency code from the raw string symbol
      const code = CurrencyCode.detect({ 'raw': raw });
      if (code !== null) {
        enrichment.provenance[`currencyCode.${field}`] = {
          'agent': 'currency-normalize',
          'provenanceType': 'derived'
        };
        // Store the detected code under a currency field if not already set
        canonicalRecord['currency'] ??= code;
      }

      anyNormalized = true;
    }

    state.row.enrichment = enrichment;

    return Promise.resolve(NodeOutputBuilder.of(anyNormalized ? 'normalized' : 'skipped'));
  }
}
