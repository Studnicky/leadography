import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Protocol } from '../../src/app/worker/protocol.js';
import { TimelineHelpers } from '../../src/app/map/TimelineHelpers.js';

// burstOpacity tests
test('burstOpacity: returns 0 for negative dt (future bucket)', () => {
  assert.equal(TimelineHelpers.burstOpacity(-1000, 10_000), 0);
});
test('burstOpacity: returns 255 for dt=0 (exact hit)', () => {
  assert.equal(TimelineHelpers.burstOpacity(0, 10_000), 255);
});
test('burstOpacity: decays with positive dt', () => {
  const at0 = TimelineHelpers.burstOpacity(0, 10_000);
  const at1 = TimelineHelpers.burstOpacity(5_000, 10_000);
  const at2 = TimelineHelpers.burstOpacity(20_000, 10_000);
  assert.ok(at0 > at1, 'should be brighter at cursor hit');
  assert.ok(at1 > at2, 'should fade further past');
});
test('burstOpacity: never negative', () => {
  assert.ok(TimelineHelpers.burstOpacity(1_000_000, 100) >= 0);
});

// bucketIndexAtCursor tests
const BUCKETS: Protocol.TimelineBucketType[] = [
  { 'centroids': [], 'tMs': 1000 },
  { 'centroids': [], 'tMs': 2000 },
  { 'centroids': [], 'tMs': 3000 },
];
test('bucketIndexAtCursor: cursor before all buckets returns 0', () => {
  assert.equal(TimelineHelpers.bucketIndexAtCursor(BUCKETS, 500), 0);
});
test('bucketIndexAtCursor: cursor exactly at bucket tMs returns that index', () => {
  assert.equal(TimelineHelpers.bucketIndexAtCursor(BUCKETS, 2000), 1);
});
test('bucketIndexAtCursor: cursor between buckets returns earlier index', () => {
  assert.equal(TimelineHelpers.bucketIndexAtCursor(BUCKETS, 2500), 1);
});
test('bucketIndexAtCursor: cursor past last bucket returns last index', () => {
  assert.equal(TimelineHelpers.bucketIndexAtCursor(BUCKETS, 9999), 2);
});

// largestCentroid tests
test('largestCentroid: returns undefined for empty centroids', () => {
  assert.equal(TimelineHelpers.largestCentroid({ 'centroids': [], 'tMs': 0 }), undefined);
});
test('largestCentroid: returns the centroid with highest magnitude', () => {
  const c1: Protocol.TimelineCentroidType = { 'lat': 1, 'lng': 1, 'magnitude': 5, 'pocketId': 'a', 'tier': 'scale' };
  const c2: Protocol.TimelineCentroidType = { 'lat': 2, 'lng': 2, 'magnitude': 99, 'pocketId': 'b', 'tier': 'poison' };
  const c3: Protocol.TimelineCentroidType = { 'lat': 3, 'lng': 3, 'magnitude': 12, 'pocketId': 'c', 'tier': 'watchlist' };
  const result = TimelineHelpers.largestCentroid({ 'centroids': [c1, c2, c3], 'tMs': 0 });
  assert.equal(result?.pocketId, 'b');
});
