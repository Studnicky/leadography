/**
 * @module TrafficQuality
 *
 * Traffic-quality composite scoring — weighted average over five dimension
 * signals, classified into a four-tier band via scoreBandTier.
 *
 * Dimension weights (sum to 1.0):
 *
 *   validContactRate    0.30   — contact cleanliness (primary quality gate)
 *   approvedLeadRate    0.30   — downstream conversion quality (primary)
 *   contaminationRate   0.20   — batch cleanliness (inverted: 1 − rate)
 *   cadenceScore        0.10   — behavioral regularity signal
 *   conversionCoherence 0.10   — cross-source agreement signal
 *
 * Null dimension values are dropped; surviving dimensions are renormalized so
 * their weights always sum to 1.0. When all dimensions are null the score is 0
 * and the tier is 'poison'.
 *
 * Default tier thresholds (overrideable via options.thresholds):
 *
 *   score ≥ 0.80                → 'scale'
 *   0.50 ≤ score < 0.80         → 'watchlist'
 *   0.20 ≤ score < 0.50         → 'uncertain'
 *   score < 0.20                → 'poison'
 */

import { scoreBandTier } from './internal/scoreBandTier.js';

// ── File-local constants ──────────────────────────────────────────────────────

const DEFAULT_THRESHOLDS = {
  'poisonFloor': 0.20,
  'scaleFloor': 0.80,
  'watchFloor': 0.50
} as const;

/** A single weighted dimension entry: [normalized signal or null, weight]. */
type DimensionEntryType = readonly [number | null, number];

// ── TrafficQuality namespace ──────────────────────────────────────────────────

export namespace TrafficQuality {
  /** The four Leadography lead-quality tiers, from highest to lowest. */
  export type LeadTierType = 'poison' | 'scale' | 'uncertain' | 'watchlist';

  /** Optional tier threshold overrides for {@link TrafficQuality.composite}. */
  export type ThresholdsType = {
    /** Minimum score before a lead is classified as poison. Default: 0.20. */
    'poisonFloor': number
    /** Minimum score to qualify as scale-ready. Default: 0.80. */
    'scaleFloor': number
    /** Minimum score to qualify for the watchlist. Default: 0.50. */
    'watchFloor': number
  };

  /** Options for {@link TrafficQuality.composite}. */
  export type CompositeOptionsType = {
    /**
     * Approved lead rate in [0, 1]. Higher = better.
     * Weight: 0.30. Pass null to exclude from composite.
     */
    'approvedLeadRate': number | null
    /**
     * Behavioral cadence regularity score in [0, 1]. Higher = better.
     * Weight: 0.10. Pass null to exclude from composite.
     */
    'cadenceScore': number | null
    /**
     * Raw contamination rate in [0, 1]. Inverted internally (1 − rate) so
     * a cleaner source contributes a higher signal.
     * Weight: 0.20. Pass null to exclude from composite.
     */
    'contaminationRate': number | null
    /**
     * Cross-source conversion agreement in [0, 1]. Higher = better.
     * Weight: 0.10. Pass null to exclude from composite.
     */
    'conversionCoherence': number | null
    /**
     * Tier classification threshold overrides.
     * Omit to use the module defaults (poisonFloor=0.20, watchFloor=0.50,
     * scaleFloor=0.80).
     */
    'thresholds'?: ThresholdsType
    /**
     * Valid contact rate in [0, 1]. Higher = better.
     * Weight: 0.30. Pass null to exclude from composite.
     */
    'validContactRate': number | null
  };

  /** Result of {@link TrafficQuality.composite}. */
  export type CompositeResultType = {
    /** Weighted composite traffic-quality score in [0, 1]. */
    'score': number
    /** Four-tier lead-quality classification for this score. */
    'tier': LeadTierType
  };

  /**
   * Compute the traffic-quality composite score and four-tier classification.
   *
   * Null dimension values are excluded and the surviving weights are
   * renormalized to sum to 1.0. When all dimensions are null the score is 0
   * and the tier is 'poison'.
   *
   * @param opts - dimension signals and optional threshold overrides
   * @returns composite score in [0, 1] and four-tier classification
   */
  export function composite(opts: CompositeOptionsType): CompositeResultType {
    const {
      approvedLeadRate,
      cadenceScore,
      contaminationRate,
      conversionCoherence,
      validContactRate
    } = opts;

    const thresholds = opts.thresholds ?? DEFAULT_THRESHOLDS;

    // Invert contamination rate: lower contamination → higher quality signal.
    const cleanlinessSignal: number | null =
      contaminationRate !== null ? 1 - contaminationRate : null;

    // Ordered by dimension name (alphabetical); weights sum to 1.0.
    const dimensions: readonly DimensionEntryType[] = [
      [approvedLeadRate, 0.30],
      [cadenceScore, 0.10],
      [cleanlinessSignal, 0.20],
      [conversionCoherence, 0.10],
      [validContactRate, 0.30]
    ];

    let weightedSum = 0;
    let totalWeight = 0;

    for (const [signal, weight] of dimensions) {
      if (signal !== null) {
        weightedSum += signal * weight;
        totalWeight += weight;
      }
    }

    const score = totalWeight > 0 ? weightedSum / totalWeight : 0;
    const tier = scoreBandTier(score, thresholds);

    return {
      'score': score,
      'tier': tier
    };
  }
}
