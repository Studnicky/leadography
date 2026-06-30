/**
 * CreativeCorrelation — JSON-schema for a per-dimension-value signal
 * correlation record.
 *
 * A CreativeCorrelation captures the mean performance signal and relative lift
 * for a single group of traffic records sharing the same value of a creative
 * or attribution dimension (campaign, offer, platform, subid). Used by
 * CreativeAngleCorrelator to surface which dimension values are driving or
 * depressing quality signals relative to the global baseline.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace CreativeCorrelation {

  export const Schema = {
    '$id': 'urn:leadography:experiments:creative-correlation',
    'additionalProperties': false,
    'description': 'Signal correlation for a single dimension-value group within a set of traffic join records. Records the mean signal value for the group, its lift relative to the global mean across all records, the sample size for the group, and the rank of the group among all dimension values for the same signal.',
    'properties': {
      'dimensionField': {
        'description': 'The attribute field being correlated across records (e.g. "campaignId", "platform", "offerId", "subid"). Groups are formed by partitioning all records on this field.',
        'minLength': 1,
        'type': 'string'
      },
      'dimensionValue': {
        'description': 'The specific value of dimensionField for this group. Null dimension field values in the source records are represented as the sentinel string "__null__".',
        'minLength': 1,
        'type': 'string'
      },
      'lift': {
        'description': 'Relative lift of this group\'s signal mean versus the global mean: (groupMean - globalMean) / max(globalMean, 1e-9). Positive values indicate the group outperforms the global baseline; negative values indicate underperformance. Null when either the group mean or the global mean could not be computed (insufficient data).',
        'type': ['number', 'null']
      },
      'rank': {
        'description': 'Ordinal rank of this group among all dimension values for the same dimensionField and signal, where rank 1 indicates the highest signalMean (strongest positive correlation or highest penalty, depending on the signal). Groups with null signalMean are ranked last.',
        'minimum': 1,
        'type': 'integer'
      },
      'sampleSize': {
        'description': 'Total number of records in this dimension-value group, regardless of whether all records contributed to the signal denominator. For approvedLeadRate, records with null leadQualityStatus do not contribute to the mean but are still counted in sampleSize.',
        'minimum': 0,
        'type': 'integer'
      },
      'signal': {
        'description': 'The performance signal being measured for this correlation (e.g. "approvedLeadRate", "contamination", "suppression").',
        'minLength': 1,
        'type': 'string'
      },
      'signalMean': {
        'description': 'Mean value of the performance signal for this group. Computed using the signal-specific denominator (records with non-null leadQualityStatus for approvedLeadRate; all records for contamination and suppression). Null when the denominator is zero.',
        'type': ['number', 'null']
      }
    },
    'required': [
      'dimensionField',
      'dimensionValue',
      'lift',
      'rank',
      'sampleSize',
      'signal',
      'signalMean'
    ],
    'title': 'Creative Correlation',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `CreativeCorrelation.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
