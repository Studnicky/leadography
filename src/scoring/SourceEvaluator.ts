/**
 * @module SourceEvaluator
 *
 * Per-source traffic-quality evaluation.
 *
 * Implements the shortslop SourceEvaluator pattern:
 *   raw counts → dimension scores (Metrics) → weighted composite (TrafficQuality) → tier band.
 *
 * Dimension mapping:
 *   approvedLeadRate        ← Metrics.approvedLeadRate({approved, total})
 *   contaminationScore      ← Metrics.contaminationScore({duplicate, rejected, total})
 *                             merged with caller-supplied spikeContamination (Kalman boost)
 *   validContactRate        ← Metrics.validContactRate({total, valid})
 *   authenticityScore       ← caller-supplied behavioral signal (PatternOfLife / Trend)
 *   cplDeviation            ← caller-supplied CPL z-score deviation (PatternOfLife baseline)
 *
 * The computed unsubscribeRate is included in the returned dimensions for
 * downstream DAG consumers (segment-fold) but does not currently enter the
 * composite (no weight assigned).
 */

import { Metrics } from './Metrics.js';
import { TrafficQuality } from './TrafficQuality.js';

export namespace SourceEvaluator {
  // ────────────────────────────────────────────────────────────────────────────
  // Types (alphabetized keys)
  // ────────────────────────────────────────────────────────────────────────────

  /** Options for {@link SourceEvaluator.evaluate}. */
  export type EvaluateOptionsType = {
    /** Count of approved (converted) leads. */
    'approved': number
    /**
     * Behavioral authenticity/cadence score in [0, 1], or null if unavailable.
     * Derived externally from PatternOfLife or Trend analysis.
     * Weight in composite: wCadence.
     */
    'authenticityScore': number | null
    /**
     * CPL z-score deviation from baseline, or null if unavailable.
     * Derived externally from PatternOfLife baseline analysis.
     * Weight in composite: wMonetization (via monetization term).
     */
    'cplDeviation': number | null
    /** Count of duplicate records in the batch. */
    'duplicates': number
    /** Count of rejected records (validation failures, bad data). */
    'rejected': number
    /**
     * Kalman-derived spike contamination boost in [0, 0.5], or null if unavailable.
     * Added to the batch contamination rate to produce effectiveContaminationScore.
     */
    'spikeContamination': number | null
    /** Total records in the evaluation batch. */
    'total': number
    /** Count of unsubscribe events in the batch. */
    'unsubscribed': number
    /** Count of valid (deliverable, non-bounced) contacts. */
    'valid': number
  };

  /** Computed dimension scores from raw inputs. */
  export type EvaluateDimensionsType = {
    /** Approved lead rate [0, 1] or null when total = 0. */
    'approvedLeadRate': number | null
    /** Caller-supplied authenticity/cadence score or null. */
    'authenticityScore': number | null
    /** Effective contamination score [0, 1] or null when total = 0 and no spike. */
    'contaminationScore': number | null
    /** Caller-supplied CPL z-score deviation or null. */
    'cplDeviation': number | null
    /** Unsubscribe rate [0, 1] or null when total = 0. */
    'unsubscribeRate': number | null
    /** Valid contact rate [0, 1] or null when total = 0. */
    'validContactRate': number | null
  };

  /** Result of {@link SourceEvaluator.evaluate}. */
  export type EvaluateResultType = {
    /** Weighted composite traffic-quality score in [0, 1]. */
    'composite': number
    /** Intermediate dimension scores computed from raw inputs. */
    'dimensions': EvaluateDimensionsType
    /** Four-tier lead-quality classification. */
    'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist'
  };

  // ────────────────────────────────────────────────────────────────────────────
  // evaluate
  // ────────────────────────────────────────────────────────────────────────────

  /**
   * Evaluate a traffic source from raw lead-quality counts.
   *
   * Computes dimension scores, merges spikeContamination with batch contamination,
   * feeds them into TrafficQuality.composite, and returns the composite score,
   * tier, and all intermediate dimensions.
   *
   * @param opts - raw counts and optional behavioral signals
   * @returns composite score, four-tier classification, and dimension breakdown
   */
  export function evaluate(opts: EvaluateOptionsType): EvaluateResultType {
    const {
      approved,
      authenticityScore,
      cplDeviation,
      duplicates,
      rejected,
      spikeContamination,
      total,
      unsubscribed,
      valid
    } = opts;

    const computedApprovedLeadRate = Metrics.approvedLeadRate({
      'approved': approved,
      'total': total
    });

    const computedContaminationRate = Metrics.contaminationScore({
      'duplicate': duplicates,
      'rejected': rejected,
      'total': total
    });

    const computedUnsubscribeRate = Metrics.unsubscribeRate({
      'total': total,
      'unsubscribed': unsubscribed
    });

    const computedValidContactRate = Metrics.validContactRate({
      'total': total,
      'valid': valid
    });

    // Merge Kalman spike boost with batch contamination.
    // Non-null when either signal is present; clamped to [0, 1].
    const spike = spikeContamination ?? 0;
    const base = computedContaminationRate ?? 0;
    const effectiveContaminationScore: number | null =
      computedContaminationRate !== null || spikeContamination !== null
        ? Math.min(1, base + spike)
        : null;

    const result = TrafficQuality.composite({
      'approvedLeadRate': computedApprovedLeadRate,
      'authenticityScore': authenticityScore,
      'contaminationScore': effectiveContaminationScore,
      'cplDeviation': cplDeviation,
      'validContactRate': computedValidContactRate
    });

    const dimensions: EvaluateDimensionsType = {
      'approvedLeadRate': computedApprovedLeadRate,
      'authenticityScore': authenticityScore,
      'contaminationScore': effectiveContaminationScore,
      'cplDeviation': cplDeviation,
      'unsubscribeRate': computedUnsubscribeRate,
      'validContactRate': computedValidContactRate
    };

    return {
      'composite': result.score,
      'dimensions': dimensions,
      'tier': result.tier
    };
  }
}
