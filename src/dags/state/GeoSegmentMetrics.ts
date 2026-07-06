/**
 * GeoSegmentMetrics — bounded O(1) fold accumulator for the hot-path map
 * aggregates.
 *
 * The `segment-fold` gather node folds each scored canonical record into a
 * `GeoSegmentMetrics.Type` bucket keyed by a `DimensionKeyType`
 * (geo × daypart × device × page). These aggregates drive the map, counters,
 * and pockets list directly via the reactive store (GRAPH-STORE.md §1) — no
 * SPARQL is issued per frame.
 *
 * `sampleIris` carries back-references to the canonical record IRIs so a
 * selected pocket can expand into a bounded graph query for its evidence
 * (GIU-2, GRAPH-STORE.md §5 READ-2).
 *
 * The `FoldAccumulatorType` alias names the bounded, mutable in-memory map
 * updated in O(1) per row by the gather node. The key is a stable canonical
 * serialization of `DimensionKeyType` (alphabetized JSON).
 *
 * Compatible with the FE `Protocol.GeoSegmentMetricsType` — field names and
 * nullability are aligned so the worker→UI message protocol can transfer
 * values without transformation.
 *
 * @module
 */

export namespace GeoSegmentMetrics {

  /**
   * Dimension key that uniquely identifies a geo × daypart × device × page bucket.
   *
   * Platform, region, and offerId are NOT part of the key — they are accumulated
   * as display/drilldown facets on the bucket so that Google spend rows and
   * Everflow postback rows merge into the same geo segment, enabling cross-platform
   * monetization (ROAS) signals.
   *
   * All nullable dimensions are null when not available from the source row;
   * the fold groups them under the null bucket rather than a catch-all string.
   */
  export type DimensionKeyType = {
    /** ISO 3166-1 alpha-2 country code (e.g. 'US'). */
    'country': string;
    /** Local hour-of-day bin [0–23]. Derived via enrich-localtime. */
    'daypart': number;
    /** Device category: 'desktop' | 'mobile' | 'tablet' | null. */
    'device': string | null;
    /** Coarse geohash-3 bucket key for the H3/heatmap layer (~630 km cells). */
    'geohash': string;
    /** Canonical landing page URL key; null when absent. */
    'page': string | null;
  };

  /**
   * Drilldown facets accumulated per bucket. Not part of the fold key — used
   * for display labelling and DrillDown groupBy dimensions only.
   */
  export type FacetsType = {
    /** Unique offer IDs observed in the bucket (insertion-ordered, deduplicated). */
    'offerIds': string[];
    /** Unique ISO 3166-2 region codes observed in the bucket (deduplicated). */
    'regions': string[];
  };

  /**
   * Additive raw count accumulators. Updated in O(1) per row; never negative.
   */
  export type CountersType = {
    /** Count of postbacks with valid approval latency (for mean computation). */
    'approvalLatencyCount': number;
    /** Σ(approvedAt − occurredAt) ms for postback_fact where approvedAt present. */
    'approvalLatencyMsSum': number;
    /** Count of downstream-approved canonical records (postback approved). */
    'approvedCount': number;
    /** Count of click_fact records. */
    'clickCount': number;
    /** Count of quality_fact records with complaint === true. */
    'complaintCount': number;
    /** Count of lead_fact records with duplicateFlag === true. */
    'duplicateCount': number;
    /** Count of lead_fact records. */
    'leadCount': number;
    /** Σ PostbackEntity.payout (null → 0). */
    'payout': number;
    /** Count of postback_fact records. */
    'postbackCount': number;
    /** Σ QualityEntity.refundValue (null → 0). */
    'refundValue': number;
    /** Count of rejected / disqualified records. */
    'rejectedCount': number;
    /** Σ SpendEntity.reportedConversions (null → 0). */
    'reportedConversions': number;
    /** Σ PostbackEntity.revenue (null → 0). */
    'revenue': number;
    /** Σ QualityEntity.saleValue (null → 0). */
    'saleValue': number;
    /** Cumulative ad spend in the bucket's native currency (USD assumed). */
    'spend': number;
    /** Total records folded into this bucket (all record types). */
    'totalCount': number;
    /** Count of quality_fact records with unsubscribe === true. */
    'unsubscribeCount': number;
    /** Count of lead_fact records where emailValid === true OR phoneValid === true. */
    'validContactCount': number;
  };

  /** Bounded source-row locator used in operational evidence packets. */
  export type SourceRowEvidenceType = {
    /** Stable source file identifier carried from the upload/canonical row. */
    'sourceFileId': string;
    /** Zero-based source row number carried from the upload/canonical row. */
    'sourceRowNumber': number;
  };

  /**
   * Per-signal values used to compute the composite traffic-quality score.
   * Each field is null when insufficient data is available to compute that signal.
   */
  export type SignalsBreakdownType = {
    /** Click-cadence CV score: 1 = steady delivery, 0 = fully bursty. */
    'cadence': number | null;
    /** Rejection + duplicate + Kalman-spike contamination score [0, 1]. */
    'contamination': number | null;
    /** Approval-latency penalty relative to 7-day reference window [0, 1]. */
    'delayedValue': number | null;
    /** ROAS or CPL-stability monetization signal [0, 1]. */
    'monetization': number | null;
    /** Platform-reported vs actual postback agreement [0, 1]. */
    'platformTruth': number | null;
    /** Unsubscribe + complaint suppression penalty [0, 1]. */
    'suppression': number | null;
    /** Valid-contact-rate × approved-lead-rate product [0, 1]. */
    'validity': number | null;
  };

  /**
   * Derived quality metrics computed from `CountersType` after fold, or null
   * when the denominator is zero. Matches the scoring Metrics module outputs.
   */
  export type MetricsType = {
    /** Approved leads ÷ total leads; null when leadCount = 0. */
    'approvedLeadRate': number | null;
    /** Confidence in [0, 1] derived from sample size and metric completeness. */
    'confidence': number | null;
    /** Cost per lead (spend ÷ leadCount); null when leadCount = 0. */
    'cpl': number | null;
    /** Estimated margin (revenue − payout); always a number when revenue/payout are accumulated. */
    'margin': number | null;
    /** Revenue per lead; null when leadCount = 0. */
    'revenuePerLead': number | null;
    /** Per-signal breakdown for UI explainability; null until first evaluation. */
    'signals': SignalsBreakdownType | null;
    /** Four-tier traffic-quality band; null until first evaluation. */
    'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist' | null;
    /** Weighted composite traffic-quality score [0–1]; null until first evaluation. */
    'trafficQuality': number | null;
  };

  /**
   * One materialized bucket for a dimension combination. Written by the
   * `segment-fold` gather node; read by the reactive store and the UI
   * pocket/evidence surfaces.
   */
  export type Type = {
    /**
     * Campaign-attributed ad spend for this bucket, set by the post-fold
     * attribution pass in `SegmentFoldGather.finalize`. Null before finalize
     * runs (fold-time partial evaluations) or when the bucket belongs to no
     * campaign with click traffic.
     */
    'attributedSpend': number | null;
    /** Bounded rolling click-delta series for Kalman spike detection (capped at the configured `sourceEval.baselineMax`). */
    'clickSeries': number[];
    /** Additive count accumulators. */
    'counters': CountersType;
    /** Bounded rolling CPL observations for PatternOfLife CPL deviation (capped at the configured `sourceEval.baselineMax`). */
    'cplSeries': number[];
    /** The dimension combination that uniquely identifies this bucket. */
    'dimensionKey': DimensionKeyType;
    /**
     * Drilldown facets: deduplicated sets of platform IDs, offer IDs, and regions
     * observed across all records folded into this bucket. Not part of the fold key;
     * used for UI display and DrillDown groupBy dimensions.
     */
    'facets': FacetsType;
    /** Derived metrics (computed after counters are updated). */
    'metrics': MetricsType;
    /**
     * Deduplicated list of source platform IDs that contributed records to this
     * bucket (e.g. ['everflow', 'google']). Used to label the pocket in the UI.
     */
    'platforms': string[];
    /**
     * Canonical record IRIs sampled into this bucket for graph drilldown
     * (GIU-2). Capped at a bounded maximum (e.g. 20) to keep O(1) memory.
     */
    'sampleIris': string[];
    /**
     * Source file and row-number locators for the bounded sample. Kept beside
     * `sampleIris` so exports can prove which source rows support a money action
     * without issuing a cold graph query.
     */
    'sourceRows': SourceRowEvidenceType[];
    /** Epoch milliseconds of the most recent fold update for this bucket. */
    'updatedAt': number;
  };

  /**
   * The live in-memory fold accumulator: a plain object keyed by the
   * canonical serialization of `DimensionKeyType` (alphabetized JSON).
   *
   * Updated in O(1) per row by the `segment-fold` gather node. Ephemeral and
   * rebuildable; never persisted to the graph store.
   */
  export type FoldAccumulatorType = Record<string, Type>;

  /**
   * Campaign-level accumulators for spend attribution.
   *
   * Populated during the segment-fold reduce phase alongside the main bucket
   * accumulator. After all records are folded, `SpendAttribution.attribute`
   * uses these maps to distribute campaign-level spend across geo cells in
   * proportion to each campaign's click traffic distribution.
   *
   * - `campaignSpend`: total ad spend per campaign (from spend_fact records).
   * - `campaignCellClicks`: click count per (bucketKey, campaignId) pair
   *   (from click_fact records only — records with real geo coordinates).
   */
  export type CampaignAccumulatorsType = {
    /** click_fact click count per bucket key per campaignId. */
    'campaignCellClicks': Record<string, Record<string, number>>;
    /** Σ spend_fact.spend per campaignId. */
    'campaignSpend': Record<string, number>;
  };

  /**
   * Capped FIFO sample ring of decoded canonical records collected during the
   * load stage. Bounded to `recordClamp` entries (FIFO eviction on overflow).
   *
   * Populated by `SegmentFoldGather.reduce` alongside the fold accumulator.
   * Consumed by the deferred reify + embed stage (Wave 2) so it can process
   * canonical records without re-parsing the original file.
   */
  export type SampleRecordsType = Record<string, unknown>[];

}
