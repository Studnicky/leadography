/**
 * geohash-lod-query.test.ts — unit tests for `GeohashLodQuery.handle` against
 * a minimal structural stub of the graph store (no mocks beyond the
 * `sparqlSelect` shape). Inline fixtures only — no real ingest, no real
 * SPARQL engine.
 *
 * Covers:
 *   (a) rows group correctly at precision 2 AND at precision 4, proving
 *       precision is genuinely respected, not hardcoded.
 *   (b) a cell whose centroid falls outside the given bbox is excluded, even
 *       though its member rows were read from the unfiltered SPARQL scan.
 *   (c) a cell whose centroid falls exactly on a bbox boundary is included
 *       (inclusive bounds).
 *   (d) empty `cells` array when the graph store returns no data, or
 *       `success: false`.
 *
 * Run: npx tsx --test tests/unit/geohash-lod-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Geohash } from '../../src/dimensions/geohash.js';
import { GeohashLodQuery } from '../../src/orchestration/geohashLodQuery.js';

const silentLogger = { 'info': (_entry: unknown) => {} };

type RawBindingRowType = { 'bindings': Record<string, { 'value': string }> };

type StubGraphStoreType = {
  sparqlSelect(sparql: string): Promise<{
    'data': readonly RawBindingRowType[] | null;
    'success': boolean;
  }>;
};

/** A bbox wide enough to cover the whole globe — used when a test cares only about grouping, not the bbox filter. */
const WORLD_BBOX = { 'maxLat': 90, 'maxLng': 180, 'minLat': -90, 'minLng': -180 };

function row(lat: number, lng: number): RawBindingRowType {
  return {
    'bindings': {
      'lat': { 'value': String(lat) },
      'lng': { 'value': String(lng) }
    }
  };
}

function stubStore(data: readonly RawBindingRowType[] | null, success = true): StubGraphStoreType {
  return {
    sparqlSelect: async (_sparql: string) => { return { 'data': data, 'success': success }; }
  };
}

describe('GeohashLodQuery.handle', () => {
  it('groups rows into the correct cell at precision 2, with correct count and centroid', async () => {
    const nearA = { 'lat': 40.7128, 'lng': -74.006 };
    const nearB = { 'lat': 40.72, 'lng': -74.01 };
    const far = { 'lat': -33.8688, 'lng': 151.2093 };

    const expectedNearCell = Geohash.encode(nearA.lat, nearA.lng, 2);
    const expectedFarCell = Geohash.encode(far.lat, far.lng, 2);
    assert.notEqual(expectedNearCell, expectedFarCell, 'sanity: fixture coordinates must land in distinct geohash-2 cells');

    const data = [row(nearA.lat, nearA.lng), row(nearB.lat, nearB.lng), row(far.lat, far.lng)];

    const result = await GeohashLodQuery.handle(stubStore(data), silentLogger, 'q-1', 2, WORLD_BBOX);

    assert.equal(result.type, 'pockets:geohash-lod:result');
    assert.equal(result.queryId, 'q-1');
    assert.equal(result.cells.length, 2);

    const nearCell = result.cells.find((c) => { return c.cellId === expectedNearCell; });
    const farCell = result.cells.find((c) => { return c.cellId === expectedFarCell; });

    assert.ok(nearCell !== undefined, 'the merged near-cell must be present');
    assert.ok(farCell !== undefined, 'the far cell must be present');
    assert.equal(nearCell?.count, 2);
    assert.equal(farCell?.count, 1);

    const expectedLat = (nearA.lat + nearB.lat) / 2;
    const expectedLng = (nearA.lng + nearB.lng) / 2;
    assert.ok(Math.abs((nearCell?.lat ?? 0) - expectedLat) < 1e-9);
    assert.ok(Math.abs((nearCell?.lng ?? 0) - expectedLng) < 1e-9);
  });

  it('groups the same rows into more, finer cells at precision 4 — proving precision is respected, not hardcoded', async () => {
    // Coordinates far enough apart to land in distinct geohash-4 cells (unlike
    // the precision-2 test above, where nearA/nearB deliberately share a cell).
    const a = { 'lat': 40.7128, 'lng': -74.006 };
    const b = { 'lat': 41.5, 'lng': -74.5 };
    const c = { 'lat': -33.8688, 'lng': 151.2093 };

    const cellA = Geohash.encode(a.lat, a.lng, 4);
    const cellB = Geohash.encode(b.lat, b.lng, 4);
    const cellC = Geohash.encode(c.lat, c.lng, 4);
    assert.ok(new Set([cellA, cellB, cellC]).size === 3, 'sanity: fixture coordinates must land in 3 distinct geohash-4 cells');

    const data = [row(a.lat, a.lng), row(b.lat, b.lng), row(c.lat, c.lng)];

    const result = await GeohashLodQuery.handle(stubStore(data), silentLogger, 'q-2', 4, WORLD_BBOX);

    assert.equal(result.cells.length, 3);
    for (const cell of result.cells) {
      assert.equal(cell.count, 1);
    }
  });

  it('excludes a cell whose centroid falls outside the given bbox, even though its rows were read from the unfiltered scan', async () => {
    const inside = { 'lat': 40.0, 'lng': -74.0 };
    const outside = { 'lat': 51.5, 'lng': -0.1 }; // London — well outside a US-only bbox

    const data = [row(inside.lat, inside.lng), row(outside.lat, outside.lng)];
    const usBbox = { 'maxLat': 49.0, 'maxLng': -66.0, 'minLat': 24.0, 'minLng': -125.0 };

    const result = await GeohashLodQuery.handle(stubStore(data), silentLogger, 'q-3', 3, usBbox);

    assert.equal(result.cells.length, 1);
    const expectedInsideCell = Geohash.encode(inside.lat, inside.lng, 3);
    assert.equal(result.cells[0]?.cellId, expectedInsideCell);
  });

  it('includes a cell whose centroid falls exactly on a bbox boundary (inclusive bounds)', async () => {
    const onBoundary = { 'lat': 40.0, 'lng': -74.0 };
    const bbox = { 'maxLat': 45.0, 'maxLng': -74.0, 'minLat': 40.0, 'minLng': -80.0 };

    const data = [row(onBoundary.lat, onBoundary.lng)];

    const result = await GeohashLodQuery.handle(stubStore(data), silentLogger, 'q-4', 3, bbox);

    assert.equal(result.cells.length, 1);
    assert.equal(result.cells[0]?.lat, onBoundary.lat);
    assert.equal(result.cells[0]?.lng, onBoundary.lng);
  });

  it('returns an empty cells array when the graph store returns no data', async () => {
    const result = await GeohashLodQuery.handle(stubStore(null, true), silentLogger, 'q-5', 3, WORLD_BBOX);
    assert.deepEqual(result.cells, []);

    const resultFailure = await GeohashLodQuery.handle(stubStore([], false), silentLogger, 'q-6', 3, WORLD_BBOX);
    assert.deepEqual(resultFailure.cells, []);
  });
});
