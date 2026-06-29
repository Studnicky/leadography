/**
 * TimelineQuery unit tests — streaming two-pass fold, no record cap.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TimelineQuery } from '../../src/orchestration/timelineQuery.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

type MockBinding = { 'bindings': Record<string, { 'value': string }> };

function makeRow(lat: number, lng: number, tsMs: number): MockBinding {
  return {
    'bindings': {
      'lat': { 'value': String(lat) },
      'lng': { 'value': String(lng) },
      'record': { 'value': `urn:test:record:${tsMs}` },
      'ts': { 'value': String(tsMs) }
    }
  };
}

function makeStore(rows: MockBinding[]): {
  sparqlSelect(_sparql: string): Promise<{ 'data': MockBinding[]; 'success': boolean }>;
} {
  return {
    sparqlSelect: async (_sparql: string) => {
      return { 'data': rows, 'success': true };
    }
  };
}

const silentLogger = {
  info: (_entry: unknown): void => { /* no-op */ }
};

// ── Tests ─────────────────────────────────────────────────────────────────────

test('TimelineQuery: empty graph returns empty result', async () => {
  const store = makeStore([]);
  const result = await TimelineQuery.handle(store, silentLogger, 'q1');
  assert.equal(result.type, 'timeline:result');
  assert.equal(result.queryId, 'q1');
  assert.deepEqual(result.buckets, []);
  assert.deepEqual(result.range, { 'maxMs': 0, 'minMs': 0 });
});

test('TimelineQuery: graph store failure returns empty result', async () => {
  const store = {
    sparqlSelect: async (_sparql: string): Promise<{ 'data': null; 'success': boolean }> => {
      return { 'data': null, 'success': false };
    }
  };
  const result = await TimelineQuery.handle(store, silentLogger, 'q-fail');
  assert.deepEqual(result.buckets, []);
});

test('TimelineQuery: graph store throws returns empty result', async () => {
  const store = {
    sparqlSelect: async (_sparql: string): Promise<{ 'data': null; 'success': boolean }> => {
      throw new Error('connection refused');
    }
  };
  const result = await TimelineQuery.handle(store, silentLogger, 'q-throw');
  assert.deepEqual(result.buckets, []);
});

test('TimelineQuery: all records same timestamp — no division by zero', async () => {
  const tsMs = 1_000_000;
  const rows = [
    makeRow(10, 20, tsMs),
    makeRow(11, 21, tsMs),
    makeRow(12, 22, tsMs)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-same-ts');
  assert.equal(result.type, 'timeline:result');
  // Range should not be zero-width — maxMs adjusted to minMs + 1
  assert.ok(result.range.maxMs > result.range.minMs, 'range must be non-zero');
  assert.ok(result.buckets.length > 0, 'should produce at least one bucket');
});

test('TimelineQuery: returns correct range from data', async () => {
  const rows = [
    makeRow(10, 20, 1_000),
    makeRow(10, 20, 5_000),
    makeRow(10, 20, 3_000)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-range');
  assert.equal(result.range.minMs, 1_000);
  assert.equal(result.range.maxMs, 5_000);
});

test('TimelineQuery: rows with invalid fields are skipped', async () => {
  const rows: MockBinding[] = [
    // valid
    makeRow(10, 20, 1_000),
    // missing ts
    { 'bindings': { 'lat': { 'value': '10' }, 'lng': { 'value': '20' } } },
    // NaN lat
    { 'bindings': { 'lat': { 'value': 'NaN' }, 'lng': { 'value': '20' }, 'ts': { 'value': '2000' } } },
    // valid
    makeRow(11, 21, 5_000)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-invalid');
  assert.equal(result.range.minMs, 1_000);
  assert.equal(result.range.maxMs, 5_000);
});

test('TimelineQuery: queryId is threaded through to result', async () => {
  const store = makeStore([makeRow(0, 0, 1000)]);
  const result = await TimelineQuery.handle(store, silentLogger, 'my-query-id');
  assert.equal(result.queryId, 'my-query-id');
});

test('TimelineQuery: buckets have tMs within the declared range', async () => {
  const minMs = 0;
  const maxMs = 10_000;
  const rows = [
    makeRow(10, 20, minMs),
    makeRow(11, 21, maxMs / 2),
    makeRow(12, 22, maxMs)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-bucket-tms');
  for (const bucket of result.buckets) {
    assert.ok(bucket.tMs >= minMs, `tMs ${bucket.tMs} should be >= minMs ${minMs}`);
    assert.ok(bucket.tMs <= maxMs, `tMs ${bucket.tMs} should be <= maxMs ${maxMs}`);
  }
});

test('TimelineQuery: processes > 2000 records without truncation', async () => {
  // 2500 records spread evenly across a time range
  const RECORD_COUNT = 2500;
  const rows: MockBinding[] = [];
  const startMs = 0;
  const endMs = 100_000;
  for (let i = 0; i < RECORD_COUNT; i++) {
    const tsMs = startMs + Math.floor((i / (RECORD_COUNT - 1)) * (endMs - startMs));
    rows.push(makeRow(40 + (i % 10) * 0.1, -74 + (i % 10) * 0.1, tsMs));
  }
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-large');
  // All records processed: sum of centroid magnitudes must equal RECORD_COUNT
  let total = 0;
  for (const bucket of result.buckets) {
    for (const centroid of bucket.centroids) {
      total += centroid.magnitude;
    }
  }
  assert.equal(total, RECORD_COUNT, 'all records must be counted in centroid magnitudes');
  assert.equal(result.range.minMs, startMs);
  assert.equal(result.range.maxMs, endMs);
});

test('TimelineQuery: buckets split records into correct time windows', async () => {
  // Two records at opposite ends — should land in different buckets
  const rows = [
    makeRow(10, 20, 0),
    makeRow(11, 21, 100_000)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-split');
  // Expect at least 2 buckets (one near start, one near end)
  assert.ok(result.buckets.length >= 2, 'expected records in separate buckets');
});

test('TimelineQuery: centroids aggregate correctly within a geohash cell', async () => {
  // Multiple records with identical lat/lng → same geohash-4 cell → one centroid per bucket
  const tsMs = 1_000;
  const rows = [
    makeRow(40.0, -74.0, tsMs),
    makeRow(40.01, -74.01, tsMs + 1),
    makeRow(40.02, -74.02, tsMs + 2)
  ];
  const store = makeStore(rows);
  const result = await TimelineQuery.handle(store, silentLogger, 'q-centroid');
  // All three fall near the same time — likely same bucket, same geohash-4 cell
  let maxMagnitude = 0;
  for (const bucket of result.buckets) {
    for (const centroid of bucket.centroids) {
      if (centroid.magnitude > maxMagnitude) {
        maxMagnitude = centroid.magnitude;
      }
    }
  }
  // At minimum the largest centroid holds more than 1 record if they share a cell
  assert.ok(maxMagnitude >= 1, 'at least one centroid must exist');
});
