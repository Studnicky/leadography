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

function wrapLngDelta(lng: number, centerLng: number): number {
  let delta = lng - centerLng;
  while (delta > 180) { delta -= 360; }
  while (delta < -180) { delta += 360; }
  return delta;
}

function zoomForSpanDeg(spanDeg: number, minZoom: number): number {
  if (spanDeg <= 0.01) { return Math.max(minZoom, 10.5); }
  if (spanDeg <= 0.05) { return Math.max(minZoom, 9.8); }
  if (spanDeg <= 0.2) { return Math.max(minZoom, 9.1); }
  if (spanDeg <= 0.8) { return Math.max(minZoom, 8.6); }
  return minZoom;
}

function cameraTargetForBucket(bucket: Protocol.TimelineBucketType, minZoom: number): { 'lat': number; 'lng': number; 'zoom': number } | undefined {
  if (bucket.centroids.length === 0) { return undefined; }

  let totalWeight = 0;
  let latSum = 0;
  let lngSinSum = 0;
  let lngCosSum = 0;

  for (const centroid of bucket.centroids) {
    const weight = Math.max(1, centroid.magnitude);
    const lngRad = centroid.lng * Math.PI / 180;
    totalWeight += weight;
    latSum += centroid.lat * weight;
    lngSinSum += Math.sin(lngRad) * weight;
    lngCosSum += Math.cos(lngRad) * weight;
  }

  const lat = latSum / totalWeight;
  const lng = Math.atan2(lngSinSum, lngCosSum) * 180 / Math.PI;
  let maxLatDelta = 0;
  let maxLngDelta = 0;

  for (const centroid of bucket.centroids) {
    maxLatDelta = Math.max(maxLatDelta, Math.abs(centroid.lat - lat));
    maxLngDelta = Math.max(maxLngDelta, Math.abs(wrapLngDelta(centroid.lng, lng)));
  }

  const spanDeg = Math.max(maxLatDelta * 2, maxLngDelta * 2);
  return { 'lat': lat, 'lng': lng, 'zoom': zoomForSpanDeg(spanDeg, minZoom) };
}

export const TimelineHelpers = {
  'bucketCameraTarget': cameraTargetForBucket,
  'bucketIndexAtCursor': bucketIndexAtCursor,
  'burstOpacity': burstOpacity,
  'largestCentroid': largestCentroid
} as const;
