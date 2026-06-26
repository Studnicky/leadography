/**
 * @module SourceEvaluator
 *
 * Per-source traffic-quality evaluation.
 *
 * Implements the shortslop SourceEvaluator pattern:
 *   raw counts → dimension scores (Metrics) → weighted composite (TrafficQuality) → tier band.
 *
 * Dimension mapping:
 *   approvedLeadRate    ← Metrics.approvedLeadRate({approved, total})
 *   contaminationRate   ← Metrics.contaminationScore({duplicate, rejected, total})
 *   validContactRate    ← Metrics.validContactRate({total, valid})
 *   cadenceScore        ← caller-supplied behavioral signal (PatternOfLife / Trend)
 *   conversionCoherence ← caller-supplied coherence signal (Disagreement analysis)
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
     * Behavioral cadence regularity score in [0, 1], or null if unavailable.
     * Derived externally from PatternOfLife or Trend analysis.
     * Weight in composite: 0.10.
     */
    'cadenceScore': number | null
    /**
     * Cross-source conversion agreement score in [0, 1], or null if unavailable.
     * Derived externally from Disagreement analysis.
     * Weight in composite: 0.10.
     */
    'conversionCoherence': number | null
    /** Count of duplicate records in the batch. */
    'duplicates': number
    /** Count of rejected records (validation failures, bad data). */
    'rejected': number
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
    /** Caller-supplied cadence regularity score or null. */
    'cadenceScore': number | null
    /** Contamination rate [0, 1] or null when total = 0. */
    'contaminationRate': number | null
    /** Caller-supplied cross-source coherence score or null. */
    'conversionCoherence': number | null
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
   * Computes five dimension scores, feeds them into TrafficQuality.composite,
   * and returns the composite score, tier, and all intermediate dimensions.
   *
   * @param opts - raw counts and optional behavioral signals
   * @returns composite score, four-tier classification, and dimension breakdown
   */
  export function evaluate(opts: EvaluateOptionsType): EvaluateResultType {
    const {
      approved,
      cadenceScore,
      conversionCoherence,
      duplicates,
      rejected,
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

    const result = TrafficQuality.composite({
      'approvedLeadRate': computedApprovedLeadRate,
      'cadenceScore': cadenceScore,
      'contaminationRate': computedContaminationRate,
      'conversionCoherence': conversionCoherence,
      'validContactRate': computedValidContactRate
    });

    const dimensions: EvaluateDimensionsType = {
      'approvedLeadRate': computedApprovedLeadRate,
      'cadenceScore': cadenceScore,
      'contaminationRate': computedContaminationRate,
      'conversionCoherence': conversionCoherence,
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
