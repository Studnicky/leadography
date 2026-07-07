/**
 * windowed-pockets-query.test.ts — unit tests for `WindowedPocketsQuery.handle`
 * against a minimal structural stub of the graph store (no mocks beyond the
 * `sparqlSelect` shape). Inline fixtures only — no real ingest, no real
 * SPARQL engine.
 *
 * Covers:
 *   (a) rows outside [start,end] are excluded from the result.
 *   (b) rows inside the window are grouped into the correct geohash-3 cell
 *       with correct count and centroid (mean lat/lng).
 *   (c) empty `densities` array when no rows match the window, or when the
 *       graph store returns no data.
 *
 * Run: npx tsx --test tests/e2e/windowed-pockets-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Geohash } from '../../src/dimensions/geohash.js';
import { WindowedPocketsQuery } from '../../src/orchestration/windowedPocketsQuery.js';

const silentLogger = { 'info': (_entry: unknown) => {} };

type RawBindingRowType = { 'bindings': Record<string, { 'value': string }> };

type StubGraphStoreType = {
  sparqlSelect(sparql: string): Promise<{
    'data': readonly RawBindingRowType[] | null;
    'success': boolean;
  }>;
};

function row(ts: string, lat: number, lng: number): RawBindingRowType {
  return {
    'bindings': {
      'lat': { 'value': String(lat) },
      'lng': { 'value': String(lng) },
      'ts': { 'value': ts }
    }
  };
}

function stubStore(data: readonly RawBindingRowType[] | null, success = true): StubGraphStoreType {
  return {
    sparqlSelect: async (_sparql: string) => { return { 'data': data, 'success': success }; }
  };
}

describe('WindowedPocketsQuery.handle', () => {
  it('excludes rows outside the [start,end] window', async () => {
    const start = new Date('2024-01-10T00:00:00.000Z').getTime();
    const end = new Date('2024-01-20T00:00:00.000Z').getTime();

    const data = [
      row('2024-01-05T00:00:00.000Z', 40.0, -74.0), // before window
      row('2024-01-15T00:00:00.000Z', 40.0, -74.0), // inside window
      row('2024-01-25T00:00:00.000Z', 40.0, -74.0)  // after window
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-1', 'occurredAtUtc', start, end);

    assert.equal(result.type, 'pockets:windowed:result');
    assert.equal(result.queryId, 'q-1');
    assert.equal(result.densities.length, 1);
    assert.equal(result.densities[0]?.count, 1);
  });

  it('groups rows inside the window into the correct geohash-3 cell with correct count and centroid', async () => {
    const start = new Date('2024-01-01T00:00:00.000Z').getTime();
    const end = new Date('2024-01-31T00:00:00.000Z').getTime();

    // Two rows close together (same geohash-3 cell), one row far away (different cell).
    const nearA = { 'lat': 40.7128, 'lng': -74.006 };
    const nearB = { 'lat': 40.72, 'lng': -74.01 };
    const far = { 'lat': -33.8688, 'lng': 151.2093 };

    const expectedNearCell = Geohash.encode(nearA.lat, nearA.lng, 3);
    const expectedFarCell = Geohash.encode(far.lat, far.lng, 3);
    assert.notEqual(expectedNearCell, expectedFarCell, 'sanity: fixture coordinates must land in distinct geohash-3 cells');

    const data = [
      row('2024-01-10T00:00:00.000Z', nearA.lat, nearA.lng),
      row('2024-01-11T00:00:00.000Z', nearB.lat, nearB.lng),
      row('2024-01-12T00:00:00.000Z', far.lat, far.lng)
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-2', 'occurredAtUtc', start, end);

    assert.equal(result.densities.length, 2);

    const nearCell = result.densities.find((d) => { return d.cellId === expectedNearCell; });
    const farCell = result.densities.find((d) => { return d.cellId === expectedFarCell; });

    assert.ok(nearCell !== undefined, 'the merged near-cell must be present');
    assert.ok(farCell !== undefined, 'the far cell must be present');

    assert.equal(nearCell?.count, 2);
    assert.equal(farCell?.count, 1);

    // Centroid is the mean of the two near-cell rows.
    const expectedLat = (nearA.lat + nearB.lat) / 2;
    const expectedLng = (nearA.lng + nearB.lng) / 2;
    assert.ok(Math.abs((nearCell?.lat ?? 0) - expectedLat) < 1e-9);
    assert.ok(Math.abs((nearCell?.lng ?? 0) - expectedLng) < 1e-9);

    assert.equal(farCell?.lat, far.lat);
    assert.equal(farCell?.lng, far.lng);
  });

  it('returns an empty densities array when no rows fall inside the window', async () => {
    const start = new Date('2024-06-01T00:00:00.000Z').getTime();
    const end = new Date('2024-06-30T00:00:00.000Z').getTime();

    const data = [
      row('2024-01-05T00:00:00.000Z', 40.0, -74.0),
      row('2024-02-15T00:00:00.000Z', 41.0, -73.0)
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-3', 'occurredAtUtc', start, end);

    assert.deepEqual(result.densities, []);
  });

  it('returns an empty densities array when the graph store returns no data', async () => {
    const result = await WindowedPocketsQuery.handle(stubStore(null, true), silentLogger, 'q-4', 'occurredAtUtc', 0, 1);
    assert.deepEqual(result.densities, []);

    const resultFailure = await WindowedPocketsQuery.handle(stubStore([], false), silentLogger, 'q-5', 'occurredAtUtc', 0, 1);
    assert.deepEqual(resultFailure.densities, []);
  });
});
