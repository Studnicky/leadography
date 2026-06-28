/**
 * computeDataGaps — derive DataGap records from the stored fold accumulator.
 *
 * Pure derivation — no I/O, no mutation. Called by the worker alongside
 * postAggregateDelta so the UI always has a fresh gap picture after each
 * re-derive point (upload, retune, set-cap, set-config).
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { DataGap } from '../schemas/analysis/DataGap.js';

/** Human-readable reason strings per signal. */
const SIGNAL_REASONS: Record<DataGap.Type['signal'], string> = {
  'cadence': 'fewer than 3 non-zero click observations',
  'contamination': 'no traffic records',
  'delayedValue': 'no approval latency records',
  'monetization': 'no spend data and fewer than 3 CPL observations',
  'platformTruth': 'no postback or reported conversion data',
  'suppression': 'no traffic records',
  'validity': 'lead count or quality total is zero'
};

/** Ordered signal keys — must match DataGap.Type['signal'] enum. */
const SIGNAL_KEYS: DataGap.Type['signal'][] = [
  'cadence', 'contamination', 'delayedValue',
  'monetization', 'platformTruth', 'suppression', 'validity'
];

export namespace ComputeDataGaps {

  export type ResultType = {
    /** Per-pocket gaps: pocketId → DataGap[]. */
    'gaps': Map<string, DataGap.Type[]>;
    /** Global surface-level warnings (not tied to a single pocket). */
    'globalWarnings': string[];
    /** Set of pocketIds whose totalCount is below the live minBaselineSamples knob. */
    'lowSamplePocketIds': Set<string>;
  };

  /**
   * Derive DataGap records from every bucket in the stored fold.
   * Also produces global surface warnings when entire data surfaces are absent.
   *
   * @param fold The stored fold accumulator.
   * @param minBaselineSamples The live `sourceEval.minBaselineSamples` knob — a
   *   pocket with `totalCount < minBaselineSamples` is flagged low-sample. Sourced
   *   from config (never a module constant) so the threshold tracks operator tuning.
   */
  export function fromFold(
    fold: GeoSegmentMetrics.FoldAccumulatorType,
    minBaselineSamples: number
  ): ResultType {
    const gaps = new Map<string, DataGap.Type[]>();
    const lowSamplePocketIds = new Set<string>();

    let hasAnyPostback = false;
    let hasAnyReportedConv = false;
    let hasAnyApprovalLatency = false;

    for (const [pocketId, bucket] of Object.entries(fold)) {
      const sigs = bucket.metrics.signals;
      const bucketGaps: DataGap.Type[] = [];

      for (const signal of SIGNAL_KEYS) {
        const value: number | null = sigs === null ? null : sigs[signal];
        if (value === null) {
          bucketGaps.push({ 'pocketId': pocketId, 'reason': SIGNAL_REASONS[signal], 'signal': signal });
        }
      }

      if (bucketGaps.length > 0) {
        gaps.set(pocketId, bucketGaps);
      }

      if (bucket.counters.totalCount < minBaselineSamples) {
        lowSamplePocketIds.add(pocketId);
      }

      if (bucket.counters.postbackCount > 0) { hasAnyPostback = true; }
      if (bucket.counters.reportedConversions > 0) { hasAnyReportedConv = true; }
      if (bucket.counters.approvalLatencyCount > 0) { hasAnyApprovalLatency = true; }
    }

    const globalWarnings: string[] = [];
    const hasBuckets = Object.keys(fold).length > 0;

    if (hasBuckets && !hasAnyPostback && !hasAnyReportedConv) {
      globalWarnings.push(
        'no downstream value data: platformTruth and delayedValue signals require postback or conversion records — ingest postback or CRM data to enable these signals'
      );
    } else if (hasBuckets && !hasAnyApprovalLatency) {
      globalWarnings.push(
        'no approval latency data: delayedValue signal requires postback records with approval timestamps'
      );
    }

    return { 'gaps': gaps, 'globalWarnings': globalWarnings, 'lowSamplePocketIds': lowSamplePocketIds };
  }

}
