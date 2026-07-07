/**
 * majority-fit.test.ts — pure-function coverage for the 3D globe's
 * majority-fit heuristic (MajorityFit.compute, consumed by
 * DeckGlobeController.fit): count-weighted centroid + the majority radius
 * covering 80% of the weighted pocket mass. Deliberately does not import
 * DeckGlobeController.ts or any @deck.gl module — deck.gl's runtime import
 * chain (`@luma.gl/shadertools` → `wgsl_reflect`) cannot load under plain
 * Node, only under Vite/a browser, which is exactly why this math lives in
 * its own deck.gl-free module.
 *
 * Run: npx tsx --test tests/e2e/majority-fit.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GlobePanGeometry } from '../../src/app/dpad/GlobePanGeometry.js';
import { MajorityFit } from '../../src/app/dpad/MajorityFit.js';

test('compute: returns null for an empty input (caller supplies its own fallback)', () => {
  assert.equal(MajorityFit.compute([]), null);
});

test('compute: centers on the count-weighted centroid, not the plain mean', () => {
  const result = MajorityFit.compute([
    { 'count': 100, 'lat': 10, 'lng': 10 },
    { 'count': 1, 'lat': 20, 'lng': 20 }
  ]);
  assert.ok(result !== null);
  // Weighted mean pulls hard toward the heavy point (10,10), far from the
  // unweighted mean (15, 15).
  assert.ok(result.lat < 15, `expected latitude pulled toward 10, got ${result.lat}`);
  assert.ok(result.lng < 15, `expected longitude pulled toward 10, got ${result.lng}`);
});

test('compute: an even-weighted pair centers exactly on the midpoint', () => {
  const result = MajorityFit.compute([
    { 'count': 1, 'lat': 0, 'lng': 0 },
    { 'count': 1, 'lat': 10, 'lng': 20 }
  ]);
  assert.ok(result !== null);
  assert.ok(Math.abs(result.lat - 5) < 1e-9);
  assert.ok(Math.abs(result.lng - 10) < 1e-9);
});

test('compute: a tighter cluster yields a smaller majority radius than a wide spread', () => {
  const tight = MajorityFit.compute([
    { 'count': 1, 'lat': 10, 'lng': 10 },
    { 'count': 1, 'lat': 10.1, 'lng': 10.1 }
  ]);
  const wide = MajorityFit.compute([
    { 'count': 1, 'lat': 0, 'lng': 0 },
    { 'count': 1, 'lat': 40, 'lng': 40 }
  ]);
  assert.ok(tight !== null && wide !== null);
  assert.ok(
    tight.radiusDeg < wide.radiusDeg,
    `expected tight-cluster radius (${tight.radiusDeg}) < wide-spread radius (${wide.radiusDeg})`
  );
});

test('compute: a single far-flung outlier barely moves the majority radius', () => {
  const majorityCluster = Array.from({ 'length': 20 }, (_v, i) => {
    return { 'count': 1, 'lat': 10 + i * 0.01, 'lng': 10 + i * 0.01 };
  });
  const withOutlier = [...majorityCluster, { 'count': 1, 'lat': -80, 'lng': 170 }];

  const cleanResult = MajorityFit.compute(majorityCluster);
  const outlierResult = MajorityFit.compute(withOutlier);
  assert.ok(cleanResult !== null && outlierResult !== null);
  // 80% coverage of 21 points excludes the single outlier (16.8 of 21
  // weight is covered well before the outlier is reached), so the radius
  // barely moves versus the outlier-free set.
  const delta = Math.abs(cleanResult.radiusDeg - outlierResult.radiusDeg);
  assert.ok(delta < 5, `expected near-identical radius, delta was ${delta} degrees`);
});

test('compute: radius is floored at MIN_RADIUS_DEG for an extremely tight (near-duplicate) cluster', () => {
  const result = MajorityFit.compute([
    { 'count': 1, 'lat': 10, 'lng': 10 },
    { 'count': 1, 'lat': 10.0001, 'lng': 10.0001 }
  ]);
  assert.ok(result !== null);
  assert.equal(result.radiusDeg, MajorityFit.MIN_RADIUS_DEG);
});

test('compute: a single point centers there with the floor radius', () => {
  const result = MajorityFit.compute([{ 'count': 7, 'lat': 33, 'lng': -12 }]);
  assert.ok(result !== null);
  assert.equal(result.lat, 33);
  assert.ok(Math.abs(result.lng + 12) < 1e-9, `expected longitude near -12, got ${result.lng}`);
  assert.equal(result.radiusDeg, MajorityFit.MIN_RADIUS_DEG);
});

test('compute: a zero/negative count is floored to weight 1, never divides by zero', () => {
  const result = MajorityFit.compute([
    { 'count': 0, 'lat': 10, 'lng': 10 },
    { 'count': -3, 'lat': 20, 'lng': 20 }
  ]);
  assert.ok(result !== null);
  assert.ok(Number.isFinite(result.lat));
  assert.ok(Number.isFinite(result.lng));
  assert.ok(Number.isFinite(result.radiusDeg));
});

test('compute: antimeridian-spanning points center near the wrapped longitude, not the prime meridian', () => {
  const result = MajorityFit.compute([
    { 'count': 10, 'lat': 5, 'lng': 179 },
    { 'count': 10, 'lat': 6, 'lng': -179 }
  ]);
  assert.ok(result !== null);
  assert.ok(Math.abs(result.lng) >= 170, `expected wrapped longitude near the antimeridian, got ${result.lng}`);
});

test('globe pan: scales by visible viewport longitude span', () => {
  const wide = GlobePanGeometry.pan(
    { 'latitude': 0, 'longitude': 0 },
    {
      'height': 500,
      'key': 'wide',
      'latMax': 60,
      'latMin': -60,
      'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
      'mode': '3d',
      'normalizedCenterLng': 0,
      'strategy': 'globe-visible-region',
      'width': 1000
    },
    100,
    0
  );
  const narrow = GlobePanGeometry.pan(
    { 'latitude': 0, 'longitude': 0 },
    {
      'height': 500,
      'key': 'narrow',
      'latMax': 10,
      'latMin': -10,
      'lngIntervals': [{ 'maxLng': 30, 'minLng': -30 }],
      'mode': '3d',
      'normalizedCenterLng': 0,
      'strategy': 'globe-visible-region',
      'width': 1000
    },
    100,
    0
  );

  assert.ok(wide.longitude > narrow.longitude, `expected wide viewport pan ${wide.longitude} to exceed narrow ${narrow.longitude}`);
  assert.equal(wide.longitude, 36);
  assert.equal(narrow.longitude, 6);
});

test('globe pan: preserves antimeridian wrapping across split visible longitude intervals', () => {
  const result = GlobePanGeometry.pan(
    { 'latitude': 0, 'longitude': 179 },
    {
      'height': 500,
      'key': 'split',
      'latMax': 20,
      'latMin': -20,
      'lngIntervals': [
        { 'maxLng': 180, 'minLng': 170 },
        { 'maxLng': -170, 'minLng': -180 }
      ],
      'mode': '3d',
      'normalizedCenterLng': 179,
      'strategy': 'globe-visible-region',
      'width': 1000
    },
    100,
    0
  );

  assert.equal(result.longitude, -179);
});
