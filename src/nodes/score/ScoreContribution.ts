/**
 * ScoreContribution — per-record scoring envelope for the score-record →
 * segment-fold pipeline seam.
 *
 * `ScoreRecordNode` writes one `Type` value to state metadata under
 * `METADATA_KEY` after evaluating a canonical+enriched record.
 * `SegmentFoldGather` reads it back from each clone state and folds it into
 * the bounded `GeoSegmentMetrics.FoldAccumulatorType` stored at `AGGREGATES_KEY`
 * in the parent state.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';

export namespace ScoreContribution {

  /**
   * Dotted-path key under which `SegmentFoldGather` stores and reads the live
   * fold accumulator in the gather parent state via `StateAccessorInterface`.
   */
  export const AGGREGATES_KEY = 'geoSegments' as const;

  /**
   * Metadata key under which `ScoreRecordNode` stores the per-record
   * contribution on the clone state. `SegmentFoldGather` reads it back via
   * `cloneState.getMetadata(METADATA_KEY)`.
   */
  export const METADATA_KEY = 'score.contribution' as const;

  /**
   * Per-record contribution written to state metadata by `ScoreRecordNode`.
   * Carries additive counter deltas and the dimension key identifying the
   * target `GeoSegmentMetrics` bucket. Per-record quality signals are included
   * when the record kind yields quality metrics; null otherwise.
   */
  export type Type = {
    /** Count of approved postback / quality events (0 or 1 per record). */
    'approvedDelta': number;
    /** Count of click events: 1 for click_fact; 0 otherwise. */
    'clickDelta': number;
    /** Dimension combination that uniquely identifies the target bucket. */
    'dimensionKey': GeoSegmentMetrics.DimensionKeyType;
    /** Count of lead_fact records (0 or 1). */
    'leadDelta': number;
    /** Weighted composite quality score [0–1]; null for non-quality record kinds. */
    'perRecordComposite': number | null;
    /** Four-tier quality band; null for non-quality record kinds. */
    'perRecordTier': 'poison' | 'scale' | 'uncertain' | 'watchlist' | null;
    /** Count of postback_fact records (0 or 1). */
    'postbackDelta': number;
    /** Canonical IRI for sampleIris sampling; null when not yet minted. */
    'recordIri': string | null;
    /** Count of rejected postback / quality records (0 or 1). */
    'rejectedDelta': number;
    /** Spend delta from a spend_fact record in the bucket currency (USD). */
    'spendDelta': number;
    /** Always 1: one record, one total-count increment. */
    'totalDelta': number;
  };

}
