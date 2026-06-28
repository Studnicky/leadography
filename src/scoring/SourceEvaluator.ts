/**
 * @module SourceEvaluator
 *
 * Per-source traffic-quality evaluation.
 *
 * Implements the shortslop SourceEvaluator pattern:
 *   raw counts → signal values (Metrics) → composite (TrafficQuality) → tier band.
 *
 * Signal mapping from EvaluateOptionsType inputs:
 *   validity        = validContactRate × approvedLeadRate (null if either null)
 *   monetization    = max(0, 1 − min(1, |cplDeviation|)) (null if cplDeviation null)
 *   platformTruth   = null (not available from these inputs)
 *   cadence         = authenticityScore (pass-through)
 *   contamination   = min(1, base + spike)  where base = (rejected+duplicates)/total,
 *                     spike = spikeContamination ?? 0
 *   suppression     = unsubscribed / total (null if total = 0)
 *   delayedValue    = null (not available from these inputs)
 *
 * The `dimensions` field preserves the historical output shape for downstream
 * DAG consumers (segment-fold, tests) — field names unchanged.
 */

import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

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
     * Maps to the cadence signal.
     */
    'authenticityScore': number | null
    /**
     * CPL z-score deviation from baseline, or null if unavailable.
     * Derived externally from PatternOfLife baseline analysis.
     * Maps to the monetization signal: max(0, 1 − |cplDeviation|).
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

  /**
   * Optional composite overrides for {@link SourceEvaluator.evaluate}.
   * When omitted, {@link TrafficQuality.composite} uses its module defaults.
   */
  export type EvaluateOverridesType = {
    /** Per-signal weight + enable config override. When omitted, defaults are used. */
    'signalsConfig'?: ConfigEntity.Type['signals']
    /** Tier-band threshold overrides. */
    'thresholds'?: TrafficQuality.ThresholdsType
  };

  /** Callable shape of {@link SourceEvaluator.evaluate} for dependency injection. */
  export type EvaluateFnType = (
    opts: EvaluateOptionsType,
    overrides?: EvaluateOverridesType
  ) => EvaluateResultType;

  // ────────────────────────────────────────────────────────────────────────────
  // evaluate
  // ────────────────────────────────────────────────────────────────────────────

  /** Default per-signal config used when no override is supplied. */
  const _DEFAULT_SIGNALS_CONFIG: ConfigEntity.Type['signals'] = {
    'cadence': { 'enabled': true, 'weight': 0.20 },
    'contamination': { 'enabled': true, 'weight': 0.25 },
    'delayedValue': { 'enabled': true, 'weight': 0.10 },
    'monetization': { 'enabled': true, 'weight': 0.30 },
    'platformTruth': { 'enabled': true, 'weight': 0.20 },
    'suppression': { 'enabled': true, 'weight': 0.15 },
    'validity': { 'enabled': true, 'weight': 0.30 }
  };

  /**
   * Evaluate a traffic source from raw lead-quality counts.
   *
   * Computes dimension scores, maps them to signal values, calls
   * TrafficQuality.composite, and returns the composite score, tier, and all
   * intermediate dimensions.
   *
   * @param opts - raw counts and optional behavioral signals
   * @param overrides - optional signalsConfig and threshold overrides
   * @returns composite score, four-tier classification, and dimension breakdown
   */
  export function evaluate(opts: EvaluateOptionsType, overrides?: EvaluateOverridesType): EvaluateResultType {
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
    const spike = spikeContamination ?? 0;
    const base = computedContaminationRate ?? 0;
    const effectiveContaminationScore: number | null =
      computedContaminationRate !== null || spikeContamination !== null
        ? Math.min(1, base + spike)
        : null;

    // Map inputs to 7 signal values.
    const validitySignal: number | null =
      computedValidContactRate !== null && computedApprovedLeadRate !== null
        ? computedValidContactRate * computedApprovedLeadRate
        : null;

    const monetizationSignal: number | null =
      cplDeviation !== null
        ? Math.max(0, 1 - Math.min(1, Math.abs(cplDeviation)))
        : null;

    const signalValues: TrafficQuality.SignalValuesType = {
      'cadence': authenticityScore,
      'contamination': effectiveContaminationScore,
      'delayedValue': null,
      'monetization': monetizationSignal,
      'platformTruth': null,
      'suppression': computedUnsubscribeRate,
      'validity': validitySignal
    };

    const signalsConfig = overrides?.signalsConfig ?? _DEFAULT_SIGNALS_CONFIG;
    const compositeOpts: TrafficQuality.CompositeOptionsType = {
      'signals': signalValues,
      'signalsConfig': signalsConfig,
      ...(overrides?.thresholds !== undefined ? { 'thresholds': overrides.thresholds } : {})
    };
    const result = TrafficQuality.composite(compositeOpts);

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
