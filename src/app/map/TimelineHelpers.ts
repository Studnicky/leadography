/**
 * TimelineHelpers — pure functions for timeline playback presentation.
 * @module
 */
import type { Protocol } from '../worker/protocol.js';

/** Burst-fade opacity for a timeline bucket centroid. */
function burstOpacity(dt: number, halfLifeMs: number): number {
  if (dt < 0) {return 0;}
  return Math.round(Math.max(0, 255 * Math.exp(-dt / halfLifeMs)));
}

/** Index of the active bucket for a given cursor position (buckets sorted ascending). */
function bucketIndexAtCursor(buckets: Protocol.TimelineBucketType[], cursorMs: number): number {
  let idx = 0;
  for (let i = 0; i < buckets.length; i++) {
    if ((buckets[i]?.tMs ?? Infinity) <= cursorMs) { idx = i; } else { break; }
  }
  return idx;
}

/** Centroid with the highest magnitude in a bucket, or undefined if empty. */
function largestCentroid(bucket: Protocol.TimelineBucketType): Protocol.TimelineCentroidType | undefined {
  if (bucket.centroids.length === 0) { return undefined; }
  return bucket.centroids.reduce((best, c) => { return c.magnitude > best.magnitude ? c : best; }, bucket.centroids[0]!);
}

export const TimelineHelpers = { 'bucketIndexAtCursor': bucketIndexAtCursor, 'burstOpacity': burstOpacity, 'largestCentroid': largestCentroid } as const;
