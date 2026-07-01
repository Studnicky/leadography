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
   * Dotted-path key under which `SegmentFoldGather` stores the campaign-level
   * accumulators needed for post-fold spend attribution.
   */
  export const CAMPAIGN_ACCUMULATORS_KEY = 'campaignAccumulators' as const;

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
   * when the record type yields quality metrics; null otherwise.
   */
  export type Type = {
    /** Count of postback_fact records with valid approval latency (0 or 1). */
    'approvalLatencyCountDelta': number;
    /** Approval latency in ms for this postback_fact (0 when absent or negative). */
    'approvalLatencyMsDelta': number;
    /** Count of approved postback / quality events (0 or 1 per record). */
    'approvedDelta': number;
    /** Count of click events: 1 for click_fact; 0 otherwise. */
    'clickDelta': number;
    /** 1 if quality_fact with complaint === true; 0 otherwise. */
    'complaintDelta': number;
    /** Dimension combination that uniquely identifies the target bucket. */
    'dimensionKey': GeoSegmentMetrics.DimensionKeyType;
    /** 1 if lead_fact with duplicateFlag === true; 0 otherwise. */
    'duplicateDelta': number;
    /**
     * Campaign ID from the source record; null when absent.
     * Used to accumulate campaign-level spend and click-distribution maps
     * for post-fold spend attribution.
     */
    'campaignIdFacet': string | null;
    /**
     * Offer ID from the source record; null when absent.
     * Accumulated as a drilldown facet — not part of the bucket key.
     */
    'offerIdFacet': string | null;
    /** Source platform adapter id for this record (e.g. 'google', 'everflow'). */
    'platformFacet': string;
    /**
     * ISO 3166-2 region code from the source record; null when absent.
     * Accumulated as a drilldown facet — not part of the bucket key.
     */
    'regionFacet': string | null;
    /** Count of lead_fact records (0 or 1). */
    'leadDelta': number;
    /** PostbackEntity.payout (> 0) or 0. */
    'payoutDelta': number;
    /** Weighted composite quality score [0–1]; null for non-quality record types. */
    'perRecordComposite': number | null;
    /** Four-tier quality band; null for non-quality record types. */
    'perRecordTier': 'poison' | 'scale' | 'uncertain' | 'watchlist' | null;
    /** Count of postback_fact records (0 or 1). */
    'postbackDelta': number;
    /** Canonical IRI for sampleIris sampling; null when not yet minted. */
    'recordIri': string | null;
    /** QualityEntity.refundValue (> 0) or 0. */
    'refundValueDelta': number;
    /** Count of rejected postback / quality records (0 or 1). */
    'rejectedDelta': number;
    /** SpendEntity.reportedConversions (floored, > 0) or 0. */
    'reportedConversionsDelta': number;
    /** PostbackEntity.revenue (> 0) or 0. */
    'revenueDelta': number;
    /** QualityEntity.saleValue (> 0) or 0. */
    'saleValueDelta': number;
    /** Spend delta from a spend_fact record in the bucket currency (USD). */
    'spendDelta': number;
    /** Always 1: one record, one total-count increment. */
    'totalDelta': number;
    /** 1 if quality_fact with unsubscribe === true; 0 otherwise. */
    'unsubscribeDelta': number;
    /** 1 if lead_fact with emailValid === true OR phoneValid === true; 0 otherwise. */
    'validContactDelta': number;
  };

}
