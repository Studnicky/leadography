/**
 * @module TrafficQuality
 *
 * Traffic-quality composite scoring over 7 named signals, classified into a
 * four-tier band via scoreBandTier.
 *
 * Formula:
 *
 *   No enabled, non-null positive signal (validity, monetization,
 *   platformTruth, cadence) exists → 'uncertain', score 0 (insufficient
 *   evidence, not a scored worst case).
 *
 *   Otherwise:
 *
 *   Positive signals (validity, monetization, platformTruth, cadence):
 *     base = Σ(signal × weight) / Σ(weight)  over enabled, non-null signals
 *
 *   Penalty signals (contamination, suppression, delayedValue):
 *     penalty = Σ(signal × weight)  over enabled, non-null signals (NOT normalized)
 *
 *   score = clamp01(base − penalty)
 *
 * Per-signal weights and enable toggles are supplied via `signalsConfig`
 * (a `ConfigEntity.Type['signals']` slice). Disabling a signal excludes it
 * entirely from both the base and penalty computations.
 *
 * Default tier thresholds (overrideable via options.thresholds):
 *
 *   score ≥ 0.75                → 'scale'
 *   0.50 ≤ score < 0.75         → 'watchlist'
 *   0.30 ≤ score < 0.50         → 'uncertain'
 *   score < 0.30                → 'poison'
 */

import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { scoreBandTier } from './internal/scoreBandTier.js';

// ── TrafficQuality namespace ──────────────────────────────────────────────────

export namespace TrafficQuality {
  /** The four Leadography lead-quality tiers, from highest to lowest. */
  export type LeadTierType = 'poison' | 'scale' | 'uncertain' | 'watchlist';

  /** Optional tier threshold overrides for {@link TrafficQuality.composite}. */
  export type ThresholdsType = {
    /** Minimum score before a lead is classified as poison. Default: 0.30. */
    'poisonFloor': number
    /** Minimum score to qualify as scale-ready. Default: 0.75. */
    'scaleFloor': number
    /** Minimum score to qualify for the watchlist. Default: 0.50. */
    'watchFloor': number
  };

  /**
   * Signal values for the 7-signal composite.
   * Each field is null when insufficient data is available to compute that signal;
   * null signals with their config's `enabled: true` are excluded from the computation
   * (weight not counted) but do NOT disable other signals.
   */
  export type SignalValuesType = {
    /** Click-cadence CV stability [0, 1]: 1=steady, 0=fully bursty. */
    'cadence': number | null;
    /** Contamination score [0, 1]: rejection + duplicate fraction + Kalman spike boost. */
    'contamination': number | null;
    /** Delayed-value penalty [0, 1]: approval latency relative to 7-day reference. */
    'delayedValue': number | null;
    /** Monetization signal [0, 1]: ROAS fraction or CPL-stability score. */
    'monetization': number | null;
    /** Platform-truth signal [0, 1]: reported-conversions vs postback agreement. */
    'platformTruth': number | null;
    /** Suppression penalty [0, 1]: unsubscribe + complaint rate. */
    'suppression': number | null;
    /** Validity signal [0, 1]: validContactRate × approvedLeadRate. */
    'validity': number | null;
  };

  /** Options for {@link TrafficQuality.composite}. */
  export type CompositeOptionsType = {
    /** Computed signal values (null = no data for that signal). */
    'signals': SignalValuesType;
    /** Per-signal weight + enable configuration from `ConfigEntity.Type['signals']`. */
    'signalsConfig': ConfigEntity.Type['signals'];
    /** Tier classification threshold overrides. */
    'thresholds'?: ThresholdsType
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
    'poisonFloor': 0.30,
    'scaleFloor': 0.75,
    'watchFloor': 0.50
  };

  /**
   * Compute the traffic-quality composite score and four-tier classification.
   *
   * Positive signals (validity, monetization, platformTruth, cadence) contribute
   * to a normalized base score. Penalty signals (contamination, suppression,
   * delayedValue) are subtracted directly (not normalized).
   *
   * Disabled or null signals are excluded from all computations. The base
   * denominator counts only enabled non-null positive signals, so disabling
   * a signal does not dilute others.
   *
   * When every positive signal (validity, monetization, platformTruth,
   * cadence) is disabled or null, there is no evidence to score the bucket
   * against — not evidence that it scored the worst possible value. Such a
   * bucket classifies as `'uncertain'` rather than falling through to a
   * poison-range score built entirely from a defaulted base of 0.
   *
   * @param opts - signal values, per-signal config, and optional threshold overrides
   * @returns composite score in [0, 1] and four-tier classification
   */
  export function composite(opts: CompositeOptionsType): CompositeResultType {
    const { signals, signalsConfig } = opts;
    const thresholds = opts.thresholds ?? DEFAULT_THRESHOLDS;

    let positiveWeightedSum = 0;
    let positiveTotalWeight = 0;
    if (signalsConfig.validity.enabled && signals.validity !== null) {
      positiveWeightedSum += signals.validity * signalsConfig.validity.weight;
      positiveTotalWeight += signalsConfig.validity.weight;
    }
    if (signalsConfig.monetization.enabled && signals.monetization !== null) {
      positiveWeightedSum += signals.monetization * signalsConfig.monetization.weight;
      positiveTotalWeight += signalsConfig.monetization.weight;
    }
    if (signalsConfig.platformTruth.enabled && signals.platformTruth !== null) {
      positiveWeightedSum += signals.platformTruth * signalsConfig.platformTruth.weight;
      positiveTotalWeight += signalsConfig.platformTruth.weight;
    }
    if (signalsConfig.cadence.enabled && signals.cadence !== null) {
      positiveWeightedSum += signals.cadence * signalsConfig.cadence.weight;
      positiveTotalWeight += signalsConfig.cadence.weight;
    }

    if (positiveTotalWeight === 0) {
      return { 'score': 0, 'tier': 'uncertain' };
    }

    const base = positiveWeightedSum / positiveTotalWeight;

    let penalty = 0;
    if (signalsConfig.contamination.enabled && signals.contamination !== null) {
      penalty += signals.contamination * signalsConfig.contamination.weight;
    }
    if (signalsConfig.suppression.enabled && signals.suppression !== null) {
      penalty += signals.suppression * signalsConfig.suppression.weight;
    }
    if (signalsConfig.delayedValue.enabled && signals.delayedValue !== null) {
      penalty += signals.delayedValue * signalsConfig.delayedValue.weight;
    }

    const score = Math.max(0, Math.min(1, base - penalty));
    const tier = scoreBandTier(score, thresholds);

    return { 'score': score, 'tier': tier };
  }
}
