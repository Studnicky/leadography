/**
 * PatternOfLife — per-entity rolling baseline and behavioral anomaly detection.
 *
 * Rolling baseline mean/std, z-score deviation, and isAnomalous.
 *
 * Design: pure functions over readonly inputs — no state, no I/O, deterministic.
 * All anomaly detection is z-score based (classical statistical baseline), giving
 * a principled null hypothesis: "this entity's activity is within its normal
 * distribution." Detection fires on deviation, not on absolute volume.
 */

/**
 * Per-entity rolling baseline + z-score anomaly detection.
 *
 * All methods are pure — identical inputs always produce identical outputs.
 * No Date.now(), Math.random(), or external I/O.
 */
export namespace PatternOfLife {
  /**
   * Rolling baseline statistics for a single entity's mention series.
   */
  export type EntityBaselineType = {
    /** Arithmetic mean of the rolling window. */
    'mean': number
    /**
     * Population standard deviation of the rolling window.
     * Zero when the window has fewer than 2 observations or all values are equal.
     */
    'std': number
  };

  /**
   * Compute the rolling baseline (mean, std) over a series of mention counts.
   *
   * When `windowSize` is provided, only the most recent `windowSize` values
   * are used. When omitted (or larger than the series), the full series is used.
   *
   * Uses population standard deviation (divides by N, not N-1) — appropriate
   * for the full observed window rather than a sample estimator.
   *
   * @param series     - time-ordered mention counts (e.g. from TrendAnalyzer.bucketize)
   * @param windowSize - rolling window length (default: full series)
   */
  export function baseline(series: readonly number[], windowSize?: number): EntityBaselineType {
    const window = windowSize !== undefined && windowSize < series.length
      ? series.slice(series.length - windowSize)
      : series;

    if (window.length === 0) {
      return { 'mean': 0, 'std': 0 };
    }

    let sum = 0;
    for (const v of window) {
      sum += v;
    }
    const mean = sum / window.length;

    let sumSq = 0;
    for (const v of window) {
      const diff = v - mean;
      sumSq += diff * diff;
    }
    const std = Math.sqrt(sumSq / window.length);

    return { 'mean': mean, 'std': std };
  }

  /**
   * Compute the z-score deviation of a single observation from a baseline.
   *
   * deviation = (value − mean) / std
   *
   * When std = 0 (all baseline values are equal), returns 0 if value equals the
   * mean (no deviation from a constant baseline), or Infinity if value differs
   * (any deviation from a perfectly constant baseline is infinitely anomalous).
   *
   * @param value - the observation to evaluate
   * @param b     - baseline computed from `PatternOfLife.baseline`
   */
  export function deviation(value: number, b: EntityBaselineType): number {
    if (b.std === 0) {
      return value === b.mean ? 0 : Infinity;
    }
    return (value - b.mean) / b.std;
  }

  /**
   * Determine whether an observation is anomalous relative to the baseline.
   *
   * An observation is anomalous when |z-score| > sigma threshold.
   * Default threshold is 2σ (covers ~95.4% of a normal distribution).
   *
   * @param value - the observation to evaluate
   * @param b     - baseline from `PatternOfLife.baseline`
   * @param sigma - z-score threshold (default: 2.0)
   */
  export function isAnomalous(value: number, b: EntityBaselineType, sigma = 2.0): boolean {
    return Math.abs(deviation(value, b)) > sigma;
  }
}
