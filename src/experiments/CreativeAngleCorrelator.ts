/**
 * CreativeAngleCorrelator — groups traffic join records by a creative or
 * attribution dimension and computes per-group signal statistics.
 *
 * For each unique value of the chosen dimension field, the correlator
 * computes the mean performance signal, the lift relative to the global
 * baseline across all records, and the ordinal rank among all groups.
 * Results are sorted by signalMean descending (null last), with rank 1
 * indicating the group with the highest signal mean.
 *
 * @module
 */

import type { CreativeCorrelation } from '../schemas/analysis/CreativeCorrelation.js';
import type { TrafficJoinRecord } from '../schemas/analysis/TrafficJoinRecord.js';

// ── Internal types ────────────────────────────────────────────────────────────

type GroupAccumulator = {
  'denominator': number;
  'numerator': number;
  'totalCount': number;
};

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace CreativeAngleCorrelator {

  /** Attribution dimension fields supported for grouping. */
  export type DimensionFieldType = 'campaignId' | 'offerId' | 'platform' | 'subid';

  /** Performance signals supported for correlation. */
  export type CorrelationSignalType = 'approvedLeadRate' | 'contamination' | 'suppression';

  /**
   * Group records by dimensionField, compute the requested signal mean per
   * group and globally, then return correlation records sorted by signalMean
   * descending (null last) with rank assigned from position.
   */
  export function correlate(input: {
    readonly 'dimensionField': DimensionFieldType;
    readonly 'records': readonly TrafficJoinRecord.Type[];
    readonly 'signal': CorrelationSignalType;
  }): CreativeCorrelation.Type[] {
    const { dimensionField, records, signal } = input;

    if (records.length === 0) {
      return [];
    }

    const groups = new Map<string, GroupAccumulator>();
    let globalNumerator = 0;
    let globalDenominator = 0;

    for (const record of records) {
      const rawValue = record[dimensionField];
      const key = rawValue ?? '__null__';

      const acc = groups.get(key) ?? { 'denominator': 0, 'numerator': 0, 'totalCount': 0 };
      acc.totalCount += 1;

      const contrib = signalContribution(record, signal);
      if (contrib !== null) {
        acc.numerator += contrib.numerator;
        acc.denominator += contrib.denominator;
        globalNumerator += contrib.numerator;
        globalDenominator += contrib.denominator;
      }

      groups.set(key, acc);
    }

    const globalMean = globalDenominator === 0 ? null : globalNumerator / globalDenominator;

    type Intermediate = {
      'key': string;
      'lift': number | null;
      'sampleSize': number;
      'signalMean': number | null;
    };

    const intermediates: Intermediate[] = [];

    for (const [key, acc] of groups) {
      const signalMean = acc.denominator === 0 ? null : acc.numerator / acc.denominator;
      const lift =
        signalMean !== null && globalMean !== null
          ? (signalMean - globalMean) / Math.max(globalMean, 1e-9)
          : null;
      intermediates.push({ 'key': key, 'lift': lift, 'sampleSize': acc.totalCount, 'signalMean': signalMean });
    }

    intermediates.sort((a, b) => {
      if (a.signalMean === null && b.signalMean === null) {return 0;}
      if (a.signalMean === null) {return 1;}
      if (b.signalMean === null) {return -1;}
      return b.signalMean - a.signalMean;
    });

    return intermediates.map((item, idx): CreativeCorrelation.Type => {return {
      'dimensionField': dimensionField,
      'dimensionValue': item.key,
      'lift': item.lift,
      'rank': idx + 1,
      'sampleSize': item.sampleSize,
      'signal': signal,
      'signalMean': item.signalMean
    };});
  }

}

// ── Module-private helpers ────────────────────────────────────────────────────

function signalContribution(
  record: TrafficJoinRecord.Type,
  signal: CreativeAngleCorrelator.CorrelationSignalType
): { 'denominator': number; 'numerator': number; } | null {
  if (signal === 'approvedLeadRate') {
    if (record.leadQualityStatus === null) {
      return null; // exclude from denominator
    }
    return {
      'denominator': 1,
      'numerator': record.leadQualityStatus === 'approved' ? 1 : 0
    };
  }

  if (signal === 'contamination') {
    return {
      'denominator': 1,
      'numerator': record.duplicateFlag === true || record.complaint === true ? 1 : 0
    };
  }

  // suppression
  return {
    'denominator': 1,
    'numerator': record.unsubscribe === true || record.complaint === true ? 1 : 0
  };
}
