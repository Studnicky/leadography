/**
 * EvaluateBucket — pure per-bucket scoring derivation.
 *
 * Reconstructs a `GeoSegmentMetrics.MetricsType` from a bucket's stored raw
 * inputs (counters + bounded click/CPL series) and a config slice
 * (`signals`, `tierThresholds`, `sourceEval`). No mutation, no I/O —
 * deterministic for a given input.
 *
 * This is the single source of per-bucket scoring shared by two callers:
 *   - `SegmentFoldGather.recomputeMetrics` at fold time (with `CONFIG_DEFAULTS`
 *     so ingest behaviour is byte-identical across config reloads).
 *   - The worker's recalc-on-config-change path, which re-derives every stored
 *     bucket's metrics from the live config WITHOUT re-ingesting.
 *
 * ## Signal computation
 *
 * Seven signals are derived from stored counters and series:
 *
 *   validity      = (validContactCount/leadCount) × (approvedCount/qualityTotal)
 *                   null when either denominator is 0
 *   monetization  = spend>0 → min(1, (revenue+saleValue)/spend / ROAS_TARGET)
 *                   else if cplSeries.length>=MIN_CV_OBSERVATIONS →
 *                     max(0, 1 − min(1, |cplDeviation|))
 *                   null otherwise
 *   platformTruth = 1 − |reportedConversions − postbackCount| /
 *                     max(reportedConversions, postbackCount)
 *                   null when either reportedConversions = 0 or postbackCount = 0
 *                   (requires both sides to compare — absent data is not a discrepancy)
 *   cadence       = min(1, cv / (2 × CV_THRESHOLD))  over non-zero click entries
 *                   (near-zero CV = bot-regular = low authenticity)
 *                   null when fewer than MIN_CV_OBSERVATIONS non-zero entries
 *   contamination = min(1, (rejectedCount+duplicateCount)/totalCount + spikeBoost)
 *                   null when totalCount=0 and no spike
 *   suppression   = (unsubscribeCount+complaintCount)/totalCount
 *                   null when totalCount=0
 *   delayedValue  = min(1, meanApprovalLatencyMs / LATENCY_TARGET_MS)
 *                   null when approvalLatencyCount=0
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

import { Kalman } from '../../scoring/internal/kalman.js';
import { PatternOfLife } from '../../scoring/internal/patternOfLife.js';
import { Metrics } from '../../scoring/Metrics.js';
import { TrafficQuality } from '../../scoring/TrafficQuality.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Minimum total records for full sample-size confidence score. */
const MIN_CONFIDENCE_SAMPLE = 30;

/** Minimum observations for cadence CV computation or CPL deviation. */
const MIN_CV_OBSERVATIONS = 3;

/** Target ROAS for monetization normalization: ROAS=2 → monetization=1.0. */
const ROAS_TARGET = 2;

/** Reference approval latency for delayedValue normalization (7 days in ms). */
const LATENCY_TARGET_MS = 7 * 24 * 3600 * 1000;

// ── EvaluateBucket ────────────────────────────────────────────────────────────

export namespace EvaluateBucket {

  /** Input for {@link EvaluateBucket.evaluate}. */
  export type InputType = {
    /**
     * Campaign-attributed ad spend for this bucket in USD.
     *
     * When provided (post-fold attribution pass), replaces `counters.spend`
     * for all monetization computations (ROAS, CPL, margin). When absent,
     * falls back to `counters.spend` so the call site is backward-compatible
     * with fold-time partial evaluations.
     */
    'attributedSpend'?: number;
    /** Bounded rolling click-delta series for Kalman spike detection. */
    'clickSeries': number[];
    /** Additive count accumulators for the bucket. */
    'counters': GeoSegmentMetrics.CountersType;
    /**
     * Bounded rolling CPL observations. Must already include the current CPL
     * (callers append before evaluating); this function never mutates it.
     */
    'cplSeries': number[];
    /** Per-signal weight + enable configuration. */
    'signals': ConfigEntity.Type['signals'];
    /** Source-evaluation detection thresholds (cadence, drift, spike). */
    'sourceEval': ConfigEntity.Type['sourceEval'];
    /** Tier-band threshold floors. */
    'tierThresholds': ConfigEntity.Type['tierThresholds'];
  };

  /**
   * Derive the full metric set for a bucket from its stored counters and
   * series under the supplied config. Pure: no inputs are mutated.
   */
  export function evaluate(input: InputType): GeoSegmentMetrics.MetricsType {
    const { attributedSpend, clickSeries, counters, cplSeries, 'signals': signalsConfig, 'sourceEval': sourceEval, tierThresholds } = input;

    // ── Effective spend ────────────────────────────────────────────────────────
    // Post-fold attribution replaces raw counters.spend for all monetization
    // signals. During fold-time partial evaluations attributedSpend is absent
    // and counters.spend is used unchanged (backward-compatible).

    const effectiveSpend = attributedSpend ?? counters.spend;

    // ── CPL ────────────────────────────────────────────────────────────────────

    const currentCpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': effectiveSpend });

    // ── Kalman spike detection ─────────────────────────────────────────────────

    // Peak |spikeScore| across the whole series — a burst anywhere in the bucket
    // is the fraud signal, not just one at the final entry. (Kalman cold-start
    // gives a small spikeScore thanks to the large initial covariance, so the
    // early states do not produce false positives.)
    const spikeScore = clickSeries.length > 0
      ? Kalman.maxAbsSpikeOverSeries(clickSeries)
      : null;
    const absSpike = spikeScore ?? 0;
    const spikeBoost: number =
      absSpike > sourceEval.driftSigma
        ? Math.min(sourceEval.spikeContaminationMax, (absSpike - sourceEval.driftSigma) * sourceEval.spikeContaminationSlope)
        : 0;

    // ── Signal: validity ───────────────────────────────────────────────────────
    // validContactRate × approvedLeadRate; null when either denominator is 0.

    const qualityTotal = counters.postbackCount > 0
      ? counters.postbackCount
      : counters.leadCount;

    const vcr: number | null = counters.leadCount > 0
      ? counters.validContactCount / counters.leadCount
      : null;

    const alr: number | null = qualityTotal > 0
      ? counters.approvedCount / qualityTotal
      : null;

    const validitySignal: number | null =
      vcr !== null && alr !== null ? vcr * alr : null;

    // ── Signal: monetization ───────────────────────────────────────────────────
    // spend > 0 → ROAS path; else CPL deviation path; null when neither available.

    let monetizationSignal: number | null = null;
    if (effectiveSpend > 0) {
      const totalRevenue = counters.revenue + counters.saleValue;
      const roas = totalRevenue / effectiveSpend;
      monetizationSignal = Math.min(1, roas / ROAS_TARGET);
    } else if (cplSeries.length >= MIN_CV_OBSERVATIONS && currentCpl !== null) {
      const baseline = PatternOfLife.baseline(cplSeries);
      const cplDeviation = PatternOfLife.deviation(currentCpl, baseline);
      monetizationSignal = Math.max(0, 1 - Math.min(1, Math.abs(cplDeviation)));
    }

    // ── Signal: platformTruth ──────────────────────────────────────────────────
    // Agreement between platform-reported conversions and actual postback count.
    // Only computed when BOTH sides have data: reportedConversions (from the ad
    // platform) AND postbackCount (from the affiliate/conversion tracker).
    // When only one side is present, there is no comparison to make — null is
    // the correct value rather than treating absent data as total discrepancy.

    let platformTruthSignal: number | null = null;
    if (counters.reportedConversions > 0 && counters.postbackCount > 0) {
      const maxConv = Math.max(counters.reportedConversions, counters.postbackCount);
      const discrepancy = Math.abs(counters.reportedConversions - counters.postbackCount);
      platformTruthSignal = 1 - Math.min(1, discrepancy / maxConv);
    }

    // ── Signal: cadence ────────────────────────────────────────────────────────
    // Authenticity from click-volume CV. Near-zero CV is the bot signal (machine-
    // regular cadence) → LOW authenticity; human-like irregularity raises it.
    // (High-CV bursts are caught separately by the contamination/Kalman signal.)

    let cadenceSignal: number | null = null;
    let nonZeroClickCount = 0;
    let nonZeroClickSum = 0;
    for (const click of clickSeries) {
      if (click > 0) {
        nonZeroClickCount += 1;
        nonZeroClickSum += click;
      }
    }
    if (nonZeroClickCount >= MIN_CV_OBSERVATIONS) {
      const mean = nonZeroClickSum / nonZeroClickCount;
      if (mean > 0) {
        let squaredDiffSum = 0;
        for (const click of clickSeries) {
          if (click > 0) {
            const diff = click - mean;
            squaredDiffSum += diff * diff;
          }
        }
        const variance = squaredDiffSum / nonZeroClickCount;
        const std = Math.sqrt(variance);
        const cv = std / mean;
        cadenceSignal = Math.min(1, cv / (2 * sourceEval.cvThreshold));
      } else {
        // All clicks are 0 but passed the filter — shouldn't happen; treat as null.
        cadenceSignal = null;
      }
    }

    // ── Signal: contamination ──────────────────────────────────────────────────
    // (rejected + duplicate) / total + Kalman spike boost.

    let contaminationSignal: number | null = null;
    if (counters.totalCount > 0 || spikeBoost > 0) {
      const baseContamination = counters.totalCount > 0
        ? (counters.rejectedCount + counters.duplicateCount) / counters.totalCount
        : 0;
      contaminationSignal = Math.min(1, baseContamination + spikeBoost);
    }

    // ── Signal: suppression ────────────────────────────────────────────────────
    // (unsubscribe + complaint) / totalCount.

    let suppressionSignal: number | null = null;
    if (counters.totalCount > 0) {
      suppressionSignal = (counters.unsubscribeCount + counters.complaintCount) / counters.totalCount;
    }

    // ── Signal: delayedValue ───────────────────────────────────────────────────
    // Mean approval latency relative to LATENCY_TARGET_MS.

    let delayedValueSignal: number | null = null;
    if (counters.approvalLatencyCount > 0) {
      const meanLatencyMs = counters.approvalLatencyMsSum / counters.approvalLatencyCount;
      delayedValueSignal = Math.min(1, meanLatencyMs / LATENCY_TARGET_MS);
    }

    // ── Signal values aggregate ────────────────────────────────────────────────

    // ── Composite ──────────────────────────────────────────────────────────────

    let nonNullSignalCount = 0;
    if (cadenceSignal !== null) { nonNullSignalCount += 1; }
    if (contaminationSignal !== null) { nonNullSignalCount += 1; }
    if (delayedValueSignal !== null) { nonNullSignalCount += 1; }
    if (monetizationSignal !== null) { nonNullSignalCount += 1; }
    if (platformTruthSignal !== null) { nonNullSignalCount += 1; }
    if (suppressionSignal !== null) { nonNullSignalCount += 1; }
    if (validitySignal !== null) { nonNullSignalCount += 1; }
    const hasAnySignal = nonNullSignalCount > 0;

    // Cold-start bypass: thin buckets that lack sufficient signal evidence must
    // not be authoritatively classified as 'poison'. A bucket is cold-start when
    // its total sample is below minBaselineSamples AND fewer than 2 signals are
    // non-null. Label it 'uncertain' so low-confidence pockets are visible but
    // not counted as fraud.
    const isColdStart =
      counters.totalCount < sourceEval.minBaselineSamples &&
      nonNullSignalCount < 2;

    let tier: GeoSegmentMetrics.MetricsType['tier'] = null;
    let trafficQuality: number | null = null;
    let signalsBreakdown: GeoSegmentMetrics.SignalsBreakdownType | null = null;

    if (isColdStart && hasAnySignal) {
      const signalValues: TrafficQuality.SignalValuesType = {
        'cadence': cadenceSignal,
        'contamination': contaminationSignal,
        'delayedValue': delayedValueSignal,
        'monetization': monetizationSignal,
        'platformTruth': platformTruthSignal,
        'suppression': suppressionSignal,
        'validity': validitySignal
      };
      tier = 'uncertain';
      signalsBreakdown = signalValues;
    } else if (hasAnySignal) {
      const signalValues: TrafficQuality.SignalValuesType = {
        'cadence': cadenceSignal,
        'contamination': contaminationSignal,
        'delayedValue': delayedValueSignal,
        'monetization': monetizationSignal,
        'platformTruth': platformTruthSignal,
        'suppression': suppressionSignal,
        'validity': validitySignal
      };
      const result = TrafficQuality.composite({
        'signals': signalValues,
        'signalsConfig': signalsConfig,
        'thresholds': tierThresholds
      });
      tier = result.tier;
      trafficQuality = result.score;
      signalsBreakdown = signalValues;
    }

    // ── Derived scalar metrics ─────────────────────────────────────────────────

    const approvedLeadRate = alr;
    // When attributed spend is available, margin = revenue − attributedSpend
    // (ad margin). Otherwise fall back to revenue − payout (affiliate margin).
    const margin = effectiveSpend > 0
      ? counters.revenue - effectiveSpend
      : Metrics.margin({ 'payout': counters.payout, 'revenue': counters.revenue });
    const revenuePerLead = Metrics.revenuePerLead({ 'leads': counters.leadCount, 'revenue': counters.revenue });

    // ── Confidence ─────────────────────────────────────────────────────────────
    // 60% sample size + 40% signal completeness (non-null / 7).

    const sampleScore = Math.min(1, counters.totalCount / MIN_CONFIDENCE_SAMPLE);
    const completeness = nonNullSignalCount / 7;
    const confidence = 0.6 * sampleScore + 0.4 * completeness;

    return {
      'approvedLeadRate': approvedLeadRate,
      'confidence': confidence,
      'cpl': currentCpl,
      'margin': counters.revenue > 0 || counters.payout > 0 || effectiveSpend > 0 ? margin : null,
      'revenuePerLead': revenuePerLead,
      'signals': signalsBreakdown,
      'tier': tier,
      'trafficQuality': trafficQuality
    };
  }

}
