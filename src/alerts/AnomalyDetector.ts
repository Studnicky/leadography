/**
 * AnomalyDetector — statistical outlier detection over a scored pocket population.
 *
 * Detection method: z-score analysis.
 *
 *   For each metric M across the pocket population:
 *     1. Collect all non-null observed values (pockets with null M are excluded).
 *     2. Compute the sample mean μ and sample standard deviation σ (Bessel-corrected,
 *        denominator n−1) over the non-null set.
 *     3. Skip M if σ = 0 (all values identical — no deviation possible) or if the
 *        non-null population is smaller than minPopulationSize.
 *     4. For each pocket with a non-null value for M, compute:
 *           z = (observedValue − μ) / σ
 *     5. If |z| ≥ zScoreThreshold, emit an Anomaly for that pocket + metric pair.
 *
 * Severity is derived from |z|:
 *   |z| ≥ 3.5 → 'critical'
 *   |z| ≥ 3.0 → 'high'
 *   |z| ≥ 2.5 → 'medium'   (the default threshold floor)
 *
 * Metrics checked:
 *   - All seven quality signals: cadence, contamination, delayedValue, monetization,
 *     platformTruth, suppression, validity  (category: 'signal-outlier')
 *   - Composite traffic-quality score: trafficQuality  (category: 'composite-outlier')
 *
 * A second, distinct detection method runs alongside the per-metric z-score
 * passes above:
 *
 *   Tier-distribution check — the tier scorer (`EvaluateBucket.evaluate`) can be
 *   individually correct for every pocket yet still produce a population-level
 *   anomaly: if a config/threshold problem (or a genuinely degenerate dataset)
 *   pushes nearly every pocket into the same tier, that 100%-one-tier state is
 *   itself the anomaly, and per-pocket z-scores against a population that IS
 *   the outlier can never detect it. When one tier's share of all scored
 *   pockets reaches `TIER_DEGENERATE_THRESHOLD`, a single dataset-level
 *   anomaly is emitted (category: 'tier-distribution') naming the dominant
 *   tier and its share — distinct from, and not derived from, the per-metric
 *   z-score passes.
 *
 * The detector is pure (no side-effects, no I/O, deterministic). It does not
 * modify the input pockets and returns a new Anomaly[] on every call.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { Anomaly } from './Anomaly.js';

// ── Internal computation helpers ──────────────────────────────────────────────

type StatsResultType = {
  readonly 'mean': number;
  readonly 'stdDev': number;
};

/** Computes sample mean and Bessel-corrected standard deviation over a numeric
 *  population. Returns null when the population has fewer than 2 values or
 *  when σ = 0 (all values identical — z-score undefined). */
class PopulationStats {
  static compute(values: readonly number[]): StatsResultType | null {
    if (values.length < 2) {return null;}

    const n = values.length;
    const sum = values.reduce((acc, v) => {return acc + v;}, 0);
    const mean = sum / n;

    const variance = values.reduce((acc, v) => {return acc + (v - mean) ** 2;}, 0) / (n - 1);
    const stdDev = Math.sqrt(variance);

    if (stdDev === 0) {return null;}

    return { 'mean': mean, 'stdDev': stdDev };
  }
}

/** Builds the human-readable reason string attached to each emitted Anomaly. */
class AnomalyReason {
  static build(
    metric: string,
    observed: number,
    z: number,
    mean: number,
    stdDev: number
  ): string {
    const direction = z > 0 ? 'above' : 'below';
    const absZ = Math.abs(z).toFixed(2);
    return (
      `${metric} value ${observed.toFixed(4)} is ${absZ}σ ${direction} ` +
      `cohort mean ${mean.toFixed(4)} (σ=${stdDev.toFixed(4)})`
    );
  }
}

/** Maps an absolute z-score to a severity band. */
function severityOf(absZ: number): Anomaly.Type['severity'] {
  if (absZ >= 3.5) {return 'critical';}
  if (absZ >= 3.0) {return 'high';}
  return 'medium';
}

/** Sentinel `pocketId` for a dataset-level (not-pocket-specific) anomaly. */
const TIER_DISTRIBUTION_POCKET_ID = 'urn:leadography:anomaly:tier-distribution';

/** Ordered list of possible tier bands, for stable iteration. */
const TIER_BANDS: readonly NonNullable<GeoSegmentMetrics.MetricsType['tier']>[] = [
  'poison',
  'scale',
  'uncertain',
  'watchlist'
] as const;

/** Maps how far a dominant tier's share exceeds its threshold to a severity band. */
function tierDistributionSeverityOf(share: number): Anomaly.Type['severity'] {
  if (share >= 1) {return 'critical';}
  if (share >= 0.97) {return 'high';}
  return 'medium';
}

/**
 * Checks whether the tier scorer's output for this population is itself
 * degenerate — one tier holding an implausibly large share of all pockets.
 * See `AnomalyDetector`'s module doc for why this can't be caught by the
 * per-metric z-score passes above (the population itself is the anomaly).
 */
class TierDistribution {
  /** Share of all pockets one tier must reach before it's flagged as degenerate. */
  static readonly DEGENERATE_SHARE_THRESHOLD = 0.95;

  static check(
    pockets: readonly AnomalyDetector.ScoredPocketType[],
    threshold: number
  ): Anomaly.Type | null {
    if (pockets.length === 0) {return null;}

    const counts: Record<string, number> = {};
    for (const tier of TIER_BANDS) {counts[tier] = 0;}
    for (const pocket of pockets) {
      const tier = pocket.metrics.tier;
      if (tier !== null) {counts[tier] = (counts[tier] ?? 0) + 1;}
    }

    let dominantTier: string | null = null;
    let dominantCount = 0;
    for (const tier of TIER_BANDS) {
      const count = counts[tier] ?? 0;
      if (count > dominantCount) {
        dominantTier = tier;
        dominantCount = count;
      }
    }
    if (dominantTier === null) {return null;}

    const share = dominantCount / pockets.length;
    if (share < threshold) {return null;}

    const pct = (share * 100).toFixed(1);
    return {
      'category': 'tier-distribution',
      'metric': 'tierDistribution',
      'observedValue': share,
      'pocketId': TIER_DISTRIBUTION_POCKET_ID,
      'populationMean': threshold,
      'populationStdDev': 0,
      'reason': `Tier distribution looks degenerate: ${pct}% of pockets are ${dominantTier} — check signal coverage or thresholds.`,
      'severity': tierDistributionSeverityOf(share),
      'zScore': share - threshold
    };
  }
}

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace AnomalyDetector {

  /**
   * Minimal pocket descriptor consumed by the detector.
   *
   * Callers build this from a `GeoSegmentMetrics.FoldAccumulatorType` entry by
   * pairing the serialized dimension key (used as `pocketId`) with the bucket's
   * `metrics` slice.
   */
  export type ScoredPocketType = {
    /** Derived quality metrics from the fold accumulator for this pocket. */
    'metrics': GeoSegmentMetrics.MetricsType;
    /** Stable identifier derived from the dimension-key serialisation. */
    'pocketId': string;
  };

  /** Configuration thresholds for the anomaly detector. */
  export type ConfigType = {
    /**
     * Minimum number of pockets (with a non-null value for the metric being
     * checked) required before the detector will compute statistics and flag
     * anomalies for that metric.
     * Default: 3.
     */
    'minPopulationSize': number;
    /**
     * Absolute z-score threshold above which a pocket is flagged as anomalous.
     * Default: 2.5 (flags the outermost ~1.2% of a normal distribution).
     */
    'zScoreThreshold': number;
  };

  /** Default configuration used when `detect` is called without a config override. */
  export const DEFAULT_CONFIG: ConfigType = {
    'minPopulationSize': 3,
    'zScoreThreshold': 2.5
  };

  /** Ordered list of quality signal keys matched to `SignalsBreakdownType`. */
  const SIGNAL_KEYS: readonly (keyof GeoSegmentMetrics.SignalsBreakdownType)[] = [
    'cadence',
    'contamination',
    'delayedValue',
    'monetization',
    'platformTruth',
    'suppression',
    'validity'
  ] as const;

  /**
   * Analyse a pocket population for statistical anomalies.
   *
   * @param pockets  - Array of scored pockets from the fold accumulator.
   * @param config   - Optional threshold overrides; defaults to `DEFAULT_CONFIG`.
   * @returns        - Array of `Anomaly.Type` records, one per (pocket, metric) pair
   *                   that exceeds the z-score threshold. Empty when no anomalies
   *                   are detected or the population is too small.
   */
  export function detect(
    pockets: readonly ScoredPocketType[],
    config?: Partial<ConfigType>
  ): Anomaly.Type[] {
    const cfg: ConfigType = {
      'minPopulationSize': config?.minPopulationSize ?? DEFAULT_CONFIG.minPopulationSize,
      'zScoreThreshold': config?.zScoreThreshold ?? DEFAULT_CONFIG.zScoreThreshold
    };

    if (pockets.length < cfg.minPopulationSize) {return [];}

    const anomalies: Anomaly.Type[] = [];

    // ── Signal-level detection ──────────────────────────────────────────────

    for (const signal of SIGNAL_KEYS) {
      type EntryType = { readonly 'pocketId': string; readonly 'value': number };

      const entries: EntryType[] = [];
      for (const pocket of pockets) {
        const sigVal = pocket.metrics.signals?.[signal] ?? null;
        if (sigVal !== null) {
          entries.push({ 'pocketId': pocket.pocketId, 'value': sigVal });
        }
      }

      if (entries.length < cfg.minPopulationSize) {continue;}

      const stats = PopulationStats.compute(entries.map(e => { const result = e.value; return result; }));
      if (stats === null) {continue;}

      for (const entry of entries) {
        const z = (entry.value - stats.mean) / stats.stdDev;
        const absZ = Math.abs(z);

        if (absZ >= cfg.zScoreThreshold) {
          anomalies.push({
            'category': 'signal-outlier',
            'metric': signal,
            'observedValue': entry.value,
            'pocketId': entry.pocketId,
            'populationMean': stats.mean,
            'populationStdDev': stats.stdDev,
            'reason': AnomalyReason.build(signal, entry.value, z, stats.mean, stats.stdDev),
            'severity': severityOf(absZ),
            'zScore': z
          });
        }
      }
    }

    // ── Composite quality score detection ──────────────────────────────────

    type QualityEntryType = { readonly 'pocketId': string; readonly 'value': number };
    const qualityEntries: QualityEntryType[] = [];

    for (const pocket of pockets) {
      const tq = pocket.metrics.trafficQuality;
      if (tq !== null) {
        qualityEntries.push({ 'pocketId': pocket.pocketId, 'value': tq });
      }
    }

    if (qualityEntries.length >= cfg.minPopulationSize) {
      const stats = PopulationStats.compute(qualityEntries.map(e => { const result = e.value; return result; }));

      if (stats !== null) {
        for (const entry of qualityEntries) {
          const z = (entry.value - stats.mean) / stats.stdDev;
          const absZ = Math.abs(z);

          if (absZ >= cfg.zScoreThreshold) {
            anomalies.push({
              'category': 'composite-outlier',
              'metric': 'trafficQuality',
              'observedValue': entry.value,
              'pocketId': entry.pocketId,
              'populationMean': stats.mean,
              'populationStdDev': stats.stdDev,
              'reason': AnomalyReason.build(
                'trafficQuality',
                entry.value,
                z,
                stats.mean,
                stats.stdDev
              ),
              'severity': severityOf(absZ),
              'zScore': z
            });
          }
        }
      }
    }

    // ── Tier-distribution detection (dataset-level, not per-pocket) ────────
    // Runs against the same `pockets` array the per-metric passes above use,
    // already gated by the `minPopulationSize` check at the top of this
    // function — a 1-2 pocket dataset can't trip this trivially.

    const tierAnomaly = TierDistribution.check(pockets, TierDistribution.DEGENERATE_SHARE_THRESHOLD);
    if (tierAnomaly !== null) {
      anomalies.push(tierAnomaly);
    }

    return anomalies;
  }

}
