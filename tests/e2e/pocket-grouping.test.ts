/**
 * pocket-grouping.test.ts — pure-function coverage for the zoom-driven LOD
 * pocket grouping (PocketGrouping): the zoom→geohash-precision table and the
 * aggregation weights (count sum, count-weighted mean score/centroid,
 * worst-tie-break dominant tier).
 *
 * Run: npx tsx --test tests/e2e/pocket-grouping.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PocketGrouping } from '../../src/app/map/PocketGrouping.js';
import { RecordLodGate } from '../../src/app/map/RecordLodGate.js';

import type { Protocol } from '../../src/app/worker/protocol.js';

function pocket(overrides: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 1,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'provided',
    'geohashCell': '',
    'lat': 0,
    'lng': 0,
    'offer': null,
    'page': null,
    'pocketId': 'p-1',
    'sampleIris': [],
    'score': 0,
    'source': null,
    'sourceRows': [],
    'tier': 'scale',
    ...overrides
  };
}

// ── precisionForZoom ─────────────────────────────────────────────────────────

test('precisionForZoom: whole-world zoom groups at precision 1', () => {
  assert.equal(PocketGrouping.precisionForZoom(0), 1);
  assert.equal(PocketGrouping.precisionForZoom(1.9), 1);
});

test('precisionForZoom: regional zoom groups at precision 2', () => {
  assert.equal(PocketGrouping.precisionForZoom(2), 2);
  assert.equal(PocketGrouping.precisionForZoom(4.9), 2);
});

test('precisionForZoom: zoom past the native geohash-3 detail level ungroups (null)', () => {
  assert.equal(PocketGrouping.precisionForZoom(5), null);
  assert.equal(PocketGrouping.precisionForZoom(22), null);
});

test('precisionForZoom: holds the previous precision across the hysteresis band at the lower breakpoint', () => {
  assert.equal(PocketGrouping.precisionForZoom(2.1, 1), 1);
  assert.equal(PocketGrouping.precisionForZoom(1.9, 2), 2);
});

test('precisionForZoom: holds the previous precision across the hysteresis band at the upper breakpoint', () => {
  assert.equal(PocketGrouping.precisionForZoom(4.9, 2), 2);
  assert.equal(PocketGrouping.precisionForZoom(5.1, 2), 2);
  assert.equal(PocketGrouping.precisionForZoom(5.3, 2), null);
});

test('RecordLodGate: enters above the upper zoom band and exits below the lower zoom band', () => {
  assert.equal(RecordLodGate.enabledForZoom(8.0, false), false);
  assert.equal(RecordLodGate.enabledForZoom(8.14, false), false);
  assert.equal(RecordLodGate.enabledForZoom(8.15, false), true);
  assert.equal(RecordLodGate.enabledForZoom(8.0, true), true);
  assert.equal(RecordLodGate.enabledForZoom(7.85, true), true);
  assert.equal(RecordLodGate.enabledForZoom(7.84, true), false);
});

// ── group(): singleton passthrough ──────────────────────────────────────────

test('group: a bucket with one member passes through unchanged (same pocketId)', () => {
  const solo = pocket({ 'lat': 51.5, 'lng': -0.1, 'pocketId': 'solo-1' });
  const result = PocketGrouping.group([solo], 1);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.pocketId, 'solo-1');
});

// ── group(): aggregation weights ────────────────────────────────────────────

test('group: count is the sum of member counts', () => {
  const members = [
    pocket({ 'count': 10, 'lat': 10, 'lng': 10, 'pocketId': 'a' }),
    pocket({ 'count': 5, 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b' })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  assert.equal(grouped?.count, 15);
});

test('group: score is the count-weighted mean of member scores', () => {
  const members = [
    pocket({ 'count': 3, 'lat': 10, 'lng': 10, 'pocketId': 'a', 'score': 0.9 }),
    pocket({ 'count': 1, 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b', 'score': 0.1 })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  // (3*0.9 + 1*0.1) / 4 = 0.7
  assert.ok(grouped !== undefined);
  assert.ok(Math.abs((grouped?.score ?? 0) - 0.7) < 1e-9);
});

test('group: lat/lng is the count-weighted centroid of member coordinates', () => {
  const members = [
    pocket({ 'count': 3, 'lat': 10, 'lng': 20, 'pocketId': 'a' }),
    pocket({ 'count': 1, 'lat': 14, 'lng': 24, 'pocketId': 'b' })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  // lat: (3*10 + 1*14)/4 = 11, lng: (3*20 + 1*24)/4 = 21
  assert.ok(grouped !== undefined);
  assert.ok(Math.abs((grouped?.lat ?? 0) - 11) < 1e-9);
  assert.ok(Math.abs((grouped?.lng ?? 0) - 21) < 1e-9);
});

test('group: a multi-member bucket gets a synthetic grp: pocketId, geoType derived, and empty sampleIris', () => {
  const members = [
    pocket({ 'lat': 10, 'lng': 10, 'pocketId': 'a', 'sampleIris': ['iri-a'] }),
    pocket({ 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b', 'sampleIris': ['iri-b'] })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  assert.ok(grouped !== undefined);
  assert.ok(PocketGrouping.isGroupPocketId(grouped?.pocketId ?? ''));
  assert.equal(grouped?.geoType, 'derived');
  assert.deepEqual(grouped?.sampleIris, []);
});

test('group: dominant tier is the plurality by weighted count', () => {
  const members = [
    pocket({ 'count': 20, 'lat': 10, 'lng': 10, 'pocketId': 'a', 'tier': 'watchlist' }),
    pocket({ 'count': 5, 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b', 'tier': 'poison' })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  assert.equal(grouped?.tier, 'watchlist');
});

test('group: a tied plurality vote breaks toward the worse tier (poison beats scale)', () => {
  const members = [
    pocket({ 'count': 10, 'lat': 10, 'lng': 10, 'pocketId': 'a', 'tier': 'scale' }),
    pocket({ 'count': 10, 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b', 'tier': 'poison' })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  assert.equal(grouped?.tier, 'poison');
});

test('group: a tied plurality vote breaks toward watchlist over scale', () => {
  const members = [
    pocket({ 'count': 7, 'lat': 10, 'lng': 10, 'pocketId': 'a', 'tier': 'scale' }),
    pocket({ 'count': 7, 'lat': 10.01, 'lng': 10.01, 'pocketId': 'b', 'tier': 'watchlist' })
  ];
  const [grouped] = PocketGrouping.group(members, 1);
  assert.equal(grouped?.tier, 'watchlist');
});

test('group: pockets in distinct geohash-1 cells (different continents) stay in separate groups', () => {
  const members = [
    pocket({ 'lat': 51.5, 'lng': -0.1, 'pocketId': 'london' }),
    pocket({ 'lat': -33.9, 'lng': 151.2, 'pocketId': 'sydney' })
  ];
  const result = PocketGrouping.group(members, 1);
  assert.equal(result.length, 2);
});

test('isGroupPocketId: true only for grp:-prefixed ids', () => {
  assert.equal(PocketGrouping.isGroupPocketId('grp:1:abc'), true);
  assert.equal(PocketGrouping.isGroupPocketId('pocket-123'), false);
});
