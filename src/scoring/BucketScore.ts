/**
 * BucketScore — single source of truth for deriving a geo pocket's metrics.
 *
 * Every path that (re)computes a bucket's composite score MUST route through
 * `BucketScore.derive`. It reads the bucket's persisted `attributedSpend` (set
 * by the post-fold spend-attribution pass) and feeds it into
 * `EvaluateBucket.evaluate`, so monetization / ROAS / CPL / margin are computed
 * from attributed spend rather than the raw campaign-centroid `counters.spend`.
 *
 * The ingest path (`runIngest`) and the config re-tune path (`Recalc.fromConfig`
 * in the worker) both call this method. Because attribution is a pure function
 * of accumulated traffic — invariant under scoring-weight / threshold changes —
 * the attributed spend is persisted on the bucket once at ingest time and reused
 * verbatim on every re-derivation. This keeps a re-tuned score consistent with
 * the score first produced at ingest.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { EvaluateBucket } from '../nodes/score/EvaluateBucket.js';

export namespace BucketScore {

  /**
   * The scoring knobs consumed by a re-derivation. A subset of
   * `ConfigEntity.Type` — only the fields that influence `trafficQuality`,
   * tiering, and the Kalman spike gate.
   */
  export type ScoringConfigType = {
    'signals': ConfigEntity.Type['signals'];
    'sourceEval': ConfigEntity.Type['sourceEval'];
    'tierThresholds': ConfigEntity.Type['tierThresholds'];
  };

  /**
   * Re-derive a bucket's full metric set from its stored counters, series, and
   * attributed spend using the supplied scoring config.
   *
   * @param bucket - The geo pocket whose `counters`, `clickSeries`, `cplSeries`,
   *   and `attributedSpend` drive the evaluation.
   * @param config - Signals, source-eval, and tier thresholds to score against.
   * @returns The recomputed `MetricsType` (composite score, tier, signals,
   *   confidence, derived ratios).
   */
  export function derive(
    bucket: GeoSegmentMetrics.Type,
    config: ScoringConfigType
  ): GeoSegmentMetrics.MetricsType {
    const input: EvaluateBucket.InputType = bucket.attributedSpend !== null
      ? {
        'attributedSpend': bucket.attributedSpend,
        'clickSeries': bucket.clickSeries,
        'counters': bucket.counters,
        'cplSeries': bucket.cplSeries,
        'signals': config.signals,
        'sourceEval': config.sourceEval,
        'tierThresholds': config.tierThresholds
      }
      : {
        'clickSeries': bucket.clickSeries,
        'counters': bucket.counters,
        'cplSeries': bucket.cplSeries,
        'signals': config.signals,
        'sourceEval': config.sourceEval,
        'tierThresholds': config.tierThresholds
      };
    return EvaluateBucket.evaluate(input);
  }

}
