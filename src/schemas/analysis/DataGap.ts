/**
 * DataGap — JSON-schema for a missing quality signal within a traffic pocket.
 *
 * Derived from `GeoSegmentMetrics.SignalsBreakdownType` — when a signal field
 * is null, the system cannot compute that quality dimension due to insufficient
 * data (e.g. no spend data → monetization is null; no lead records → validity
 * is null). A DataGap record names the affected pocket, the specific signal
 * that is missing, and the reason it could not be computed. Media buyers use
 * DataGap records to understand which quality signals are blind spots for a
 * given source and to decide whether to treat the partial score with caution.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace DataGap {

  // Private tuple — source of truth for the Signal enum; drives FromSchema inference.
  const _SIGNAL = ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'] as const;

  /** Named enum for the seven quality-signal dimensions. */
  export const Signal = Object.freeze(
    Object.fromEntries(_SIGNAL.map((v) => {return [v, v];})) as { readonly [K in typeof _SIGNAL[number]]: K }
  );
  export type SignalType = typeof _SIGNAL[number];

  export const Schema = {
    '$id': 'urn:leadography:analysis:data-gap',
    'additionalProperties': false,
    'description': 'A single missing quality signal for a traffic pocket. Emitted when one of the seven composite-score dimensions cannot be computed because the required source data is absent or the sample size is too small. A pocket accumulating several DataGap records should be treated with lower confidence — its composite score reflects only the signals that were computable, and the true quality could be higher or lower than the partial score suggests.',
    'properties': {
      'pocketId': {
        'description': 'Stable identifier of the traffic pocket that has the data gap. Use to join with the corresponding TrafficSegment and TrafficPocketScore records. A single pocket may have multiple DataGap records — one per missing signal.',
        'minLength': 1,
        'type': 'string'
      },
      'reason': {
        'description': 'Human-readable explanation of why this signal could not be computed for the pocket (e.g. "no spend or revenue data available", "leadCount is zero", "fewer than minBaselineSamples observations"). Helps the media buyer understand what additional data feed would close the gap.',
        'minLength': 1,
        'type': 'string'
      },
      'decisionUnlocked': {
        'description': 'Plain-language budget decision that becomes possible when this missing signal is resolved.',
        'minLength': 1,
        'type': 'string'
      },
      'expectedValue': {
        'description': 'Estimated dollar value of resolving this data gap for the affected pocket, derived from exposed spend/revenue/payout and pocket confidence. Zero means the current upload does not contain enough money exposure to estimate value.',
        'minimum': 0,
        'type': 'number'
      },
      'signal': {
        'description': 'The specific quality signal that is missing. One of the seven dimensions in the composite score: "cadence" (click-delivery regularity), "contamination" (fraud and rejection rate), "delayedValue" (approval latency penalty), "monetization" (ROAS or CPL stability), "platformTruth" (platform vs postback agreement), "suppression" (unsubscribe and complaint rate), or "validity" (contact deliverability × approval rate).',
        'enum': _SIGNAL
      },
      'spendAtRisk': {
        'description': 'Ad spend currently blocked from a confident cut/scale/test decision by this missing signal.',
        'minimum': 0,
        'type': 'number'
      }
    },
    'required': ['pocketId', 'reason', 'signal'],
    'title': 'Data Gap',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `DataGap.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
