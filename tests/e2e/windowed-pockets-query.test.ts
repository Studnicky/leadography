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

import type { Protocol } from '../../src/app/worker/protocol.js';

import { Geohash } from '../../src/dimensions/geohash.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { WindowedPocketsQuery } from '../../src/orchestration/windowedPocketsQuery.js';

const silentLogger = { 'info': (_entry: unknown) => {} };
const TEST_CONTEXT: Protocol.MapQueryContextType = {
  'datasetGeneration': 1,
  'dateWindowKey': 'occurredAtEpochMs:window',
  'filterKey': 'all',
  'mapMode': '2d',
  'requestSeq': 1,
  'viewportKey': 'test'
};

const FEB_15_2024 = 1_707_955_200_000;
const JAN_01_2024 = 1_704_067_200_000;
const JAN_05_2024 = 1_704_412_800_000;
const JAN_10_2024 = 1_704_844_800_000;
const JAN_11_2024 = 1_704_931_200_000;
const JAN_12_2024 = 1_705_017_600_000;
const JAN_15_2024 = 1_705_276_800_000;
const JAN_20_2024 = 1_705_708_800_000;
const JAN_25_2024 = 1_706_140_800_000;
const JAN_31_2024 = 1_706_659_200_000;
const JUN_01_2024 = 1_717_200_000_000;
const JUN_30_2024 = 1_719_705_600_000;

type RawBindingRowType = { 'bindings': Record<string, { 'value': string }> };

type StubGraphStoreType = {
  sparqlSelect(sparql: string): Promise<{
    'data': readonly RawBindingRowType[] | null;
    'success': boolean;
  }>;
};

function row(tsMs: number, lat: number, lng: number): RawBindingRowType {
  return {
    'bindings': {
      'lat': { 'value': String(lat) },
      'lng': { 'value': String(lng) },
      'ts': { 'value': String(tsMs) }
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
    const start = JAN_10_2024;
    const end = JAN_20_2024;

    const data = [
      row(JAN_05_2024, 40.0, -74.0),
      row(JAN_15_2024, 40.0, -74.0),
      row(JAN_25_2024, 40.0, -74.0)
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-1', 'occurredAtEpochMs', start, end, TEST_CONTEXT);

    assert.equal(result.type, 'pockets:windowed:result');
    assert.equal(result.queryId, 'q-1');
    assert.equal(result.densities.length, 1);
    assert.equal(result.densities[0]?.count, 1);
  });

  it('groups rows inside the window into the correct geohash-3 cell with correct count and centroid', async () => {
    const start = JAN_01_2024;
    const end = JAN_31_2024;

    // Two rows close together (same geohash-3 cell), one row far away (different cell).
    const nearA = { 'lat': 40.7128, 'lng': -74.006 };
    const nearB = { 'lat': 40.72, 'lng': -74.01 };
    const far = { 'lat': -33.8688, 'lng': 151.2093 };

    const expectedNearCell = Geohash.encode(nearA.lat, nearA.lng, 3);
    const expectedFarCell = Geohash.encode(far.lat, far.lng, 3);
    assert.notEqual(expectedNearCell, expectedFarCell, 'sanity: fixture coordinates must land in distinct geohash-3 cells');

    const data = [
      row(JAN_10_2024, nearA.lat, nearA.lng),
      row(JAN_11_2024, nearB.lat, nearB.lng),
      row(JAN_12_2024, far.lat, far.lng)
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-2', 'occurredAtEpochMs', start, end, TEST_CONTEXT);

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
    const start = JUN_01_2024;
    const end = JUN_30_2024;

    const data = [
      row(JAN_05_2024, 40.0, -74.0),
      row(FEB_15_2024, 41.0, -73.0)
    ];

    const result = await WindowedPocketsQuery.handle(stubStore(data), silentLogger, 'q-3', 'occurredAtEpochMs', start, end, TEST_CONTEXT);

    assert.deepEqual(result.densities, []);
  });

  it('returns an empty densities array when the graph store returns no data', async () => {
    const result = await WindowedPocketsQuery.handle(stubStore(null, true), silentLogger, 'q-4', 'occurredAtEpochMs', 0, 1, TEST_CONTEXT);
    assert.deepEqual(result.densities, []);

    const resultFailure = await WindowedPocketsQuery.handle(stubStore([], false), silentLogger, 'q-5', 'occurredAtEpochMs', 0, 1, TEST_CONTEXT);
    assert.deepEqual(resultFailure.densities, []);
  });

  it('uses the selected canonical date property predicate in graph queries', async () => {
    let capturedSparql = '';
    const store: StubGraphStoreType = {
      sparqlSelect: async (sparql: string) => {
        capturedSparql = sparql;
        return { 'data': [], 'success': true };
      }
    };

    await WindowedPocketsQuery.handle(store, silentLogger, 'q-date-prop', 'approvedAtEpochMs', 0, 1, TEST_CONTEXT);

    assert.match(capturedSparql, new RegExp(LeadographyIris.approvedAtEpochMsPred));
    assert.doesNotMatch(capturedSparql, new RegExp(LeadographyIris.occurredAtEpochMsPred));
  });

  it('fails closed for non-canonical date properties', async () => {
    let queryCount = 0;
    const store: StubGraphStoreType = {
      sparqlSelect: async (_sparql: string) => {
        queryCount += 1;
        return { 'data': [row(JAN_15_2024, 40, -74)], 'success': true };
      }
    };

    const result = await WindowedPocketsQuery.handle(store, silentLogger, 'q-unknown-date', 'rawDateString', 0, Number.MAX_SAFE_INTEGER, TEST_CONTEXT);
    const rawAliasResult = await WindowedPocketsQuery.handle(store, silentLogger, 'q-raw-alias-date', 'occurredAtUtc', 0, Number.MAX_SAFE_INTEGER, TEST_CONTEXT);

    assert.equal(queryCount, 0);
    assert.deepEqual(result.densities, []);
    assert.deepEqual(rawAliasResult.densities, []);
  });
});
