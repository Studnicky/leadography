/**
 * Config — scoring configuration shapes for the Leadography pipeline.
 *
 * Plain TypeScript types derived from the shortslop SourceEvalConfig and
 * SourceEvalBaselineConfig entity schemas. All json-tology, RDF, and $ref
 * infrastructure has been stripped — these are value-only shapes.
 *
 * Field semantics are unchanged from the source schemas.
 *
 * - `Config.SourceEvalType` / `Config.SOURCE_EVAL_DEFAULTS` — source evaluation tuning
 * - `Config.Baseline.Type` / `Config.Baseline.DEFAULTS` — baseline series cap
 */

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

export namespace Config {
  /**
   * Source evaluation tuning constants.
   *
   * Defaults:
   *   bucketCount         288      (288 × 5 min = 24-hour window)
   *   bucketMs            300_000  (5 minutes per bucket)
   *   cvThreshold         0.5      (coefficient-of-variation cadence cutoff)
   *   driftSigma          2.0      (z-score sigma for engagement-anomaly detection)
   *   minBaselineSamples  5        (minimum history before drift is reported)
   */
  export type SourceEvalType = {
    /**
     * Number of buckets covering the observation window.
     * Default: 288 (288 × 5 min = 24-hour window).
     */
    'bucketCount': number
    /**
     * Time-bucket width for coordinated-content burst detection in milliseconds.
     * Default: 300_000 (5 minutes).
     */
    'bucketMs': number
    /**
     * Coefficient-of-variation threshold for cadence-regularity detection.
     * Human posting CV >> threshold; bot posting CV ≈ 0.
     * Default: 0.5.
     */
    'cvThreshold': number
    /**
     * z-score sigma used in engagement-anomaly detection.
     * Default: 2.0.
     */
    'driftSigma': number
    /**
     * Minimum number of historical evaluation nodes before drift is reported.
     * Default: 5.
     */
    'minBaselineSamples': number
  };

  /** Default values for {@link Config.SourceEvalType}. */
  export const SOURCE_EVAL_DEFAULTS: SourceEvalType = {
    'bucketCount': ConfigEntity.CONFIG_DEFAULTS.sourceEval.bucketCount,
    'bucketMs': ConfigEntity.CONFIG_DEFAULTS.sourceEval.bucketMs,
    'cvThreshold': ConfigEntity.CONFIG_DEFAULTS.sourceEval.cvThreshold,
    'driftSigma': ConfigEntity.CONFIG_DEFAULTS.sourceEval.driftSigma,
    'minBaselineSamples': ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples
  };

  /**
   * Baseline series cap configuration.
   *
   * Controls the bounded-length series used by the per-platform source-evaluation
   * baseline — oldest entries are dropped past the cap.
   */
  export namespace Baseline {
    /**
     * Baseline series configuration shape.
     *
     * Default:
     *   baselineMax  50
     */
    export type Type = {
      /**
       * Bounded length of the per-dimension baseline series.
       * Oldest entries are dropped when the series exceeds this cap.
       * Default: 50.
       */
      'baselineMax': number
    };

    /** Default values for {@link Config.Baseline.Type}. */
    export const DEFAULTS: Type = {
      'baselineMax': ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax
    };
  }
}
