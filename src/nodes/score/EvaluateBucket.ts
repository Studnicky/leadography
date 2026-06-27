/**
 * EvaluateBucket — pure per-bucket scoring derivation.
 *
 * Reconstructs a `GeoSegmentMetrics.MetricsType` from a bucket's stored raw
 * inputs (counters + bounded click/CPL series) and a config slice
 * (`scoringWeights`, `sourceEval`, `tierThresholds`). No mutation, no I/O —
 * deterministic for a given input.
 *
 * This is the single source of per-bucket scoring shared by two callers:
 *   - `SegmentFoldGather.recomputeMetrics` at fold time (with `CONFIG_DEFAULTS`
 *     so ingest behaviour is byte-identical to the historical path).
 *   - The worker's recalc-on-config-change path, which re-derives every stored
 *     bucket's metrics from the live config WITHOUT re-ingesting.
 *
 * ## Config wiring
 *
 * The composite formula in `TrafficQuality` uses four named weights
 * (`wValidity / wMonetization / wCadence / wContamination`). The 6-dimension
 * `config.scoringWeights` is projected onto those four named weights by
 * default-preserving ratio scaling: each named weight is scaled by the relative
 * change of an associated config dimension against `CONFIG_DEFAULTS`. At the
 * default config every ratio is 1, so the projection yields
 * `TrafficQuality.DEFAULT_WEIGHTS` exactly (byte-identical default behaviour).
 *
 *   wValidity      ← scoringWeights.offer   (offer/approval quality)
 *   wMonetization  ← scoringWeights.source  (source monetization / CPL)
 *   wCadence       ← scoringWeights.time    (temporal cadence / authenticity)
 *   wContamination ← scoringWeights.geo     (geo contamination / fraud)
 *
 * `scoringWeights.device` and `scoringWeights.page` have no composite term in
 * the current formula and are reserved.
 *
 * `sourceEval.driftSigma` is the sigma cutoff for the Kalman spike →
 * contamination gate (default 2.0 == the historical hardcoded cutoff).
 * The remaining `sourceEval` knobs (bucketMs, bucketCount, baselineMax,
 * cvThreshold, minBaselineSamples) govern upstream source-cadence evaluation
 * during ingest and do not affect this stored-fold recompute.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { SourceEvaluator } from '../../scoring/SourceEvaluator.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { Kalman } from '../../scoring/internal/kalman.js';
import { PatternOfLife } from '../../scoring/internal/patternOfLife.js';
import { Metrics } from '../../scoring/Metrics.js';
import { TrafficQuality } from '../../scoring/TrafficQuality.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Minimum total records for full sample-size confidence score. */
const MIN_CONFIDENCE_SAMPLE = 30;

/** Maximum contamination boost contributed by a Kalman spike. */
const SPIKE_CONTAMINATION_MAX = 0.5;

/** Contamination boost per unit of spike magnitude beyond the sigma cutoff. */
const SPIKE_CONTAMINATION_SLOPE = 0.05;

/** Minimum CPL observations required before PatternOfLife deviation is computed. */
const MIN_CPL_OBSERVATIONS = 2;

// ── Weight projection ─────────────────────────────────────────────────────────

/** Scale `a` relative to baseline `b`; returns 1 when the baseline is zero. */
function ratio(a: number, b: number): number {
  return b !== 0 ? a / b : 1;
}

/**
 * Project the 6-dimension `config.scoringWeights` onto the four named composite
 * weights via default-preserving ratio scaling (see module docs).
 */
function projectWeights(
  weights: ConfigEntity.Type['scoringWeights']
): TrafficQuality.WeightsType {
  const defaults = ConfigEntity.CONFIG_DEFAULTS.scoringWeights;
  const base = TrafficQuality.DEFAULT_WEIGHTS;
  return {
    'wCadence': base.wCadence * ratio(weights.time, defaults.time),
    'wContamination': base.wContamination * ratio(weights.geo, defaults.geo),
    'wMonetization': base.wMonetization * ratio(weights.source, defaults.source),
    'wValidity': base.wValidity * ratio(weights.offer, defaults.offer)
  };
}

// ── EvaluateBucket ────────────────────────────────────────────────────────────

export namespace EvaluateBucket {

  /** Input for {@link EvaluateBucket.evaluate}. */
  export type InputType = {
    /** Bounded rolling click-delta series for Kalman spike detection. */
    'clickSeries': number[];
    /** Additive count accumulators for the bucket. */
    'counters': GeoSegmentMetrics.CountersType;
    /**
     * Bounded rolling CPL observations. Must already include the current CPL
     * (callers append before evaluating); this function never mutates it.
     */
    'cplSeries': number[];
    /** Scoring evaluator (DI). In production this is `SourceEvaluator.evaluate`. */
    'evaluate': SourceEvaluator.EvaluateFnType;
    /** Composite weight knobs (projected onto the named composite weights). */
    'scoringWeights': ConfigEntity.Type['scoringWeights'];
    /** Source-evaluation knobs; `driftSigma` gates the spike contamination. */
    'sourceEval': ConfigEntity.Type['sourceEval'];
    /** Tier-band threshold floors. */
    'tierThresholds': ConfigEntity.Type['tierThresholds'];
  };

  /**
   * Derive the full metric set for a bucket from its stored counters and
   * series under the supplied config. Pure: no inputs are mutated.
   */
  export function evaluate(input: InputType): GeoSegmentMetrics.MetricsType {
    const { clickSeries, counters, cplSeries, scoringWeights, sourceEval, tierThresholds } = input;
    const evaluateFn = input.evaluate;

    // CPL from current counters (the last cplSeries entry mirrors this value).
    const currentCpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': counters.spend });

    // Kalman spike detection over the click series.
    let spikeScore: number | null = null;
    if (clickSeries.length > 0) {
      const states = Kalman.overSeries(clickSeries);
      const lastState = states[states.length - 1];
      if (lastState !== undefined) {
        spikeScore = lastState.spikeScore;
      }
    }

    // Normalize spike → contamination boost: |spikeScore| > driftSigma → elevated.
    const sigma = sourceEval.driftSigma;
    const absSpike = spikeScore !== null ? Math.abs(spikeScore) : 0;
    const spikeContamination: number | null =
      absSpike > sigma
        ? Math.min(SPIKE_CONTAMINATION_MAX, (absSpike - sigma) * SPIKE_CONTAMINATION_SLOPE)
        : null;

    // PatternOfLife CPL deviation — requires >= 2 observations.
    let cplDeviation: number | null = null;
    if (cplSeries.length >= MIN_CPL_OBSERVATIONS && currentCpl !== null) {
      const baseline = PatternOfLife.baseline(cplSeries);
      cplDeviation = PatternOfLife.deviation(currentCpl, baseline);
    }

    // Quality evaluation (postbacks take precedence over leads as denominator).
    const qualityTotal = counters.postbackCount > 0
      ? counters.postbackCount
      : counters.leadCount;

    let approvedLeadRate: number | null = null;
    let tier: GeoSegmentMetrics.MetricsType['tier'] = null;
    let trafficQuality: number | null = null;

    if (qualityTotal > 0) {
      const evalResult = evaluateFn(
        {
          'approved': counters.approvedCount,
          'authenticityScore': null,
          'cplDeviation': cplDeviation,
          'duplicates': 0,
          'rejected': counters.rejectedCount,
          'spikeContamination': spikeContamination,
          'total': qualityTotal,
          'unsubscribed': 0,
          'valid': counters.approvedCount
        },
        { 'thresholds': tierThresholds, 'weights': projectWeights(scoringWeights) }
      );
      approvedLeadRate = evalResult.dimensions.approvedLeadRate;
      tier = evalResult.tier;
      trafficQuality = evalResult.composite;
    }

    // Confidence: 60% sample size + 40% metric completeness.
    const sampleScore = Math.min(1, counters.totalCount / MIN_CONFIDENCE_SAMPLE);
    let nonNullCount = 0;
    if (approvedLeadRate !== null) { nonNullCount += 1; }
    if (cplDeviation !== null) { nonNullCount += 1; }
    if (spikeScore !== null) { nonNullCount += 1; }
    if (qualityTotal > 0) { nonNullCount += 1; }
    const completeness = nonNullCount / 4;
    const confidence = 0.6 * sampleScore + 0.4 * completeness;

    return {
      'approvedLeadRate': approvedLeadRate,
      'confidence': confidence,
      'cpl': currentCpl,
      'margin': null,
      'revenuePerLead': null,
      'tier': tier,
      'trafficQuality': trafficQuality
    };
  }

}
