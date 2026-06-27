/**
 * @module TrafficQuality
 *
 * Traffic-quality composite scoring — TRD formula over four named signals,
 * classified into a four-tier band via scoreBandTier.
 *
 * Formula:
 *
 *   pocketScore = wValidity·(validContactRate × approvedLeadRate)
 *               + wMonetization·(1 − |cplDeviation|)
 *               + wCadence·authenticityScore
 *               − wContamination·contaminationScore
 *
 * Named weights (overrideable via options.weights; module defaults sum > 1.0
 * because contamination is subtracted, not a positive additive term):
 *
 *   wValidity      0.45   — product of valid-contact-rate × approved-lead-rate
 *   wMonetization  0.30   — 1 − |cplDeviation|, clamped to [0, 1]
 *   wCadence       0.25   — behavioral authenticity/cadence score
 *   wContamination 0.20   — subtracted contamination penalty
 *
 * Null positive-term values are dropped; surviving positive weights are
 * renormalized so they always sum to 1.0 before the contamination penalty is
 * applied. When all positive dimensions are null the base score is 0.
 * The penalty is applied after renormalization and the final score is clamped
 * to [0, 1] via Math.max(0, ...).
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

  /**
   * Named composite weights for the TRD formula.
   * Omit to use module defaults.
   */
  export type WeightsType = {
    /** Weight for the cadence/authenticity signal. Default: 0.25. */
    'wCadence': number;
    /** Weight for the contamination penalty (subtracted). Default: 0.20. */
    'wContamination': number;
    /** Weight for the monetization signal (1 − |cplDeviation|). Default: 0.30. */
    'wMonetization': number;
    /** Weight for the validity product (validContactRate × approvedLeadRate). Default: 0.45. */
    'wValidity': number;
  };

  /** Options for {@link TrafficQuality.composite}. */
  export type CompositeOptionsType = {
    'approvedLeadRate': number | null
    /**
     * Behavioral authenticity/cadence score in [0, 1]. Higher = better.
     * Weight: wCadence. Pass null to exclude from composite.
     * (Formerly cadenceScore.)
     */
    'authenticityScore': number | null
    /**
     * Contamination score in [0, 1]. Subtracted as a penalty:
     *   − wContamination · contaminationScore
     * Pass null to apply no contamination penalty.
     * (Formerly contaminationRate, which was internally inverted.)
     */
    'contaminationScore': number | null
    /**
     * CPL z-score deviation from baseline. Monetization term = 1 − |cplDeviation|,
     * clamped to [0, 1]. Pass null to exclude monetization from composite.
     * (Formerly conversionCoherence.)
     */
    'cplDeviation': number | null
    /** Tier classification threshold overrides. */
    'thresholds'?: ThresholdsType
    'validContactRate': number | null
    /**
     * Named composite weights. Omit to use module defaults
     * (wValidity=0.45, wMonetization=0.30, wCadence=0.25, wContamination=0.20).
     */
    'weights'?: WeightsType
  };

  /** Result of {@link TrafficQuality.composite}. */
  export type CompositeResultType = {
    /** Weighted composite traffic-quality score in [0, 1]. */
    'score': number
    /** Four-tier lead-quality classification for this score. */
    'tier': LeadTierType
  };

  /** Module-default tier thresholds used when {@link CompositeOptionsType.thresholds} is omitted. */
  export const DEFAULT_THRESHOLDS: ThresholdsType = {
    'poisonFloor': 0.20,
    'scaleFloor': 0.80,
    'watchFloor': 0.50
  };

  /** Module-default named composite weights used when {@link CompositeOptionsType.weights} is omitted. */
  export const DEFAULT_WEIGHTS: WeightsType = {
    'wCadence': 0.25,
    'wContamination': 0.20,
    'wMonetization': 0.30,
    'wValidity': 0.45
  };

  /**
   * Compute the traffic-quality composite score and four-tier classification
   * using the TRD formula.
   *
   * Null positive-term values are excluded; surviving weights are renormalized
   * to sum to 1.0. The contamination penalty is subtracted after renormalization
   * and the result is clamped to [0, 1]. When all positive dimensions are null
   * the score is 0 and the tier is 'poison'.
   *
   * @param opts - dimension signals, optional threshold and weight overrides
   * @returns composite score in [0, 1] and four-tier classification
   */
  export function composite(opts: CompositeOptionsType): CompositeResultType {
    const { approvedLeadRate, authenticityScore, contaminationScore, cplDeviation, validContactRate } = opts;
    const thresholds = opts.thresholds ?? DEFAULT_THRESHOLDS;
    const weights = opts.weights ?? DEFAULT_WEIGHTS;

    // Validity term: product of both rate signals (null when either is null)
    const validityTerm: number | null =
      validContactRate !== null && approvedLeadRate !== null
        ? validContactRate * approvedLeadRate
        : null;

    // Monetization term: 1 − |cplDeviation|, clamped to [0, 1]
    const monetizationTerm: number | null =
      cplDeviation !== null
        ? Math.max(0, 1 - Math.abs(cplDeviation))
        : null;

    // Positive entries (alphabetical by label)
    const positiveEntries: readonly DimensionEntryType[] = [
      [authenticityScore, weights.wCadence],
      [monetizationTerm, weights.wMonetization],
      [validityTerm, weights.wValidity]
    ];

    let weightedSum = 0;
    let totalWeight = 0;

    for (const [signal, weight] of positiveEntries) {
      if (signal !== null) {
        weightedSum += signal * weight;
        totalWeight += weight;
      }
    }

    const baseScore = totalWeight > 0 ? weightedSum / totalWeight : 0;

    // Contamination penalty — subtracted (never inverted, never a positive contributor)
    const penalty = contaminationScore !== null ? weights.wContamination * contaminationScore : 0;

    const score = Math.max(0, baseScore - penalty);
    const tier = scoreBandTier(score, thresholds);

    return { 'score': score, 'tier': tier };
  }
}
