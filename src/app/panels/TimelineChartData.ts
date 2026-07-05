/**
 * TimelineChartData — shapes timeline buckets into the flat series recharts
 * needs. Pure and React-free so it's directly unit-testable.
 *
 * Each bucket's activity is the sum of its centroids' magnitude — the same
 * per-bucket volume signal the scrubber's tooltip already implies but never
 * plots. A bucket with no centroids contributes a 0-valued point rather than
 * being dropped, so the series always has one point per bucket and never a
 * gap the x-axis would otherwise have to interpolate across.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export class TimelineChartData {
  /** Shapes timeline buckets into a recharts-ready {tMs, activity} series, one point per bucket, sorted ascending by tMs. */
  static seriesFrom(buckets: readonly Protocol.TimelineBucketType[]): { 'activity': number; 'tMs': number }[] {
    const result = [...buckets]
      .sort((a, b) => { return a.tMs - b.tMs; })
      .map((bucket) => {
        const activity = bucket.centroids.reduce((sum, c) => { return sum + c.magnitude; }, 0);
        return { 'activity': activity, 'tMs': bucket.tMs };
      });
    return result;
  }
}
