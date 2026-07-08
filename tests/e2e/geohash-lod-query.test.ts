/**
 * geohash-lod-query.test.ts — coverage for worker-owned `MapQueryIndex`
 * geohash LOD aggregation.
 *
 * The production worker answers `pockets:geohash-lod` from the generation-keyed
 * map query index. These tests exercise that indexed contract directly with
 * inline projection and sample-record fixtures.
 *
 * Run: npx tsx --test tests/e2e/geohash-lod-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { Geohash } from '../../src/dimensions/geohash.js';
import { MapQueryIndex } from '../../src/orchestration/MapQueryIndex.js';

const WORLD_VIEWPORT: Protocol.MapViewportGeometryType = {
  'height': 1,
  'key': 'world|1|1|-90.000000|90.000000|0.000000|-180.000000:180.000000',
  'latMax': 90,
  'latMin': -90,
  'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
  'mode': '2d',
  'normalizedCenterLng': 0,
  'strategy': 'mercator-bbox',
  'width': 1
};

const TEST_CONTEXT: Protocol.MapQueryContextType = {
  'datasetGeneration': 1,
  'dateWindowKey': 'none',
  'filterKey': 'none',
  'mapMode': '2d',
  'requestSeq': 1,
  'viewportKey': WORLD_VIEWPORT.key
};

function viewport(minLat: number, maxLat: number, minLng: number, maxLng: number): Protocol.MapViewportGeometryType {
  return {
    ...WORLD_VIEWPORT,
    'key': `${minLat}|${maxLat}|${minLng}|${maxLng}`,
    'latMax': maxLat,
    'latMin': minLat,
    'lngIntervals': [{ 'maxLng': maxLng, 'minLng': minLng }],
    'normalizedCenterLng': (minLng + maxLng) / 2
  };
}

function splitGlobeViewport(): Protocol.MapViewportGeometryType {
  return {
    ...WORLD_VIEWPORT,
    'key': 'globe-split-antimeridian',
    'latMax': 20,
    'latMin': -20,
    'lngIntervals': [
      { 'maxLng': 180, 'minLng': 170 },
      { 'maxLng': -170, 'minLng': -180 }
    ],
    'mode': '3d',
    'normalizedCenterLng': 179,
    'strategy': 'globe-visible-region'
  };
}

function northPoleGlobeViewport(): Protocol.MapViewportGeometryType {
  return {
    ...WORLD_VIEWPORT,
    'key': 'globe-north-pole',
    'latMax': 90,
    'latMin': 75,
    'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
    'mode': '3d',
    'normalizedCenterLng': 0,
    'strategy': 'globe-visible-region'
  };
}

function makePocket(
  pocketId: string,
  lat: number,
  lng: number,
  count = 1,
  overrides: Partial<Protocol.GeoSegmentMetricsType> = {}
): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': count,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': Geohash.encode(lat, lng, 3),
    'lat': lat,
    'lng': lng,
    'offer': null,
    'page': null,
    'pocketId': pocketId,
    'sampleIris': [],
    'score': 0.5,
    'source': null,
    'sourceRows': [],
    'tier': 'watchlist',
    ...overrides
  };
}

function record(lat: number, lng: number, index: number): Record<string, unknown> {
  return {
    'latitude': lat,
    'longitude': lng,
    'occurredAtEpochMs': 1_714_521_600_000,
    'occurredAtUtc': '2024-05-01T00:00:00.000Z',
    'sourceFileId': 'fixture',
    'sourceRowNumber': index
  };
}

function buildIndex(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  samples: ReadonlyMap<string, readonly Record<string, unknown>[]> = new Map()
): MapQueryIndex {
  const projections = new Map(pockets.map((pocket) => { return [pocket.pocketId, pocket] as const; }));
  const mutableSamples = new Map<string, Record<string, unknown>[]>();
  for (const [pocketId, records] of samples) {
    mutableSamples.set(pocketId, [...records]);
  }
  return MapQueryIndex.build({ 'projections': projections, 'sampleRecordsByPocket': mutableSamples });
}

function query(
  index: MapQueryIndex,
  pocketIds: readonly string[],
  precision: number,
  mapViewport: Protocol.MapViewportGeometryType,
  context: Protocol.MapQueryContextType = TEST_CONTEXT
): Protocol.GeohashLodResultMsgType {
  return index.geohashLod({
    'context': context,
    'pocketIds': pocketIds,
    'precision': precision,
    'queryId': 'q-geohash',
    'viewport': mapViewport
  });
}

describe('MapQueryIndex.geohashLod', () => {
  it('groups indexed pocket projections into the correct cell at precision 2, with weighted count and centroid', () => {
    const nearA = { 'lat': 40.7128, 'lng': -74.006 };
    const nearB = { 'lat': 40.72, 'lng': -74.01 };
    const far = { 'lat': -33.8688, 'lng': 151.2093 };

    const expectedNearCell = Geohash.encode(nearA.lat, nearA.lng, 2);
    const expectedFarCell = Geohash.encode(far.lat, far.lng, 2);
    assert.notEqual(expectedNearCell, expectedFarCell, 'fixture coordinates must land in distinct geohash-2 cells');

    const pockets = [
      makePocket('near-a', nearA.lat, nearA.lng, 3),
      makePocket('near-b', nearB.lat, nearB.lng, 5),
      makePocket('far', far.lat, far.lng, 7)
    ];
    const result = query(buildIndex(pockets), pockets.map((pocket) => { return pocket.pocketId; }), 2, WORLD_VIEWPORT);

    assert.equal(result.type, 'pockets:geohash-lod:result');
    assert.equal(result.queryId, 'q-geohash');
    assert.equal(result.cells.length, 2);

    const nearCell = result.cells.find((cell) => { return cell.cellId === expectedNearCell; });
    const farCell = result.cells.find((cell) => { return cell.cellId === expectedFarCell; });
    assert.ok(nearCell !== undefined, 'the merged near-cell must be present');
    assert.ok(farCell !== undefined, 'the far cell must be present');
    assert.equal(nearCell?.count, 8);
    assert.equal(farCell?.count, 7);

    const expectedLat = (nearA.lat * 3 + nearB.lat * 5) / 8;
    const expectedLng = (nearA.lng * 3 + nearB.lng * 5) / 8;
    assert.ok(Math.abs((nearCell?.lat ?? 0) - expectedLat) < 1e-9);
    assert.ok(Math.abs((nearCell?.lng ?? 0) - expectedLng) < 1e-9);
  });

  it('uses indexed sample record coordinates for fine precision cells', () => {
    const pocket = makePocket('records-pocket', 40.7128, -74.006, 3);
    const samples = new Map<string, readonly Record<string, unknown>[]>([
      [pocket.pocketId, [
        record(40.7128, -74.006, 1),
        record(41.5, -74.5, 2),
        record(-33.8688, 151.2093, 3)
      ]]
    ]);
    const result = query(buildIndex([pocket], samples), [pocket.pocketId], 4, WORLD_VIEWPORT);

    const cellIds = new Set(result.cells.map((cell) => { return cell.cellId; }));
    assert.equal(result.cells.length, 3);
    assert.ok(cellIds.has(Geohash.encode(40.7128, -74.006, 4)));
    assert.ok(cellIds.has(Geohash.encode(41.5, -74.5, 4)));
    assert.ok(cellIds.has(Geohash.encode(-33.8688, 151.2093, 4)));
    for (const cell of result.cells) {
      assert.equal(cell.count, 1);
    }
  });

  it('excludes a cell whose centroid falls outside the indexed viewport geometry', () => {
    const inside = makePocket('inside', 40.0, -74.0);
    const outside = makePocket('outside', 51.5, -0.1);
    const usViewport = viewport(24.0, 49.0, -125.0, -66.0);

    const result = query(buildIndex([inside, outside]), [inside.pocketId, outside.pocketId], 3, usViewport);

    assert.equal(result.cells.length, 1);
    assert.equal(result.cells[0]?.cellId, Geohash.encode(inside.lat, inside.lng, 3));
  });

  it('includes a cell whose centroid falls exactly on a viewport boundary', () => {
    const onBoundary = makePocket('on-boundary', 40.0, -74.0);
    const viewportOnBoundary = viewport(40.0, 45.0, -80.0, -74.0);

    const result = query(buildIndex([onBoundary]), [onBoundary.pocketId], 3, viewportOnBoundary);

    assert.equal(result.cells.length, 1);
    assert.equal(result.cells[0]?.lat, onBoundary.lat);
    assert.equal(result.cells[0]?.lng, onBoundary.lng);
  });

  it('includes both sides of a split antimeridian globe viewport and excludes off-horizon cells', () => {
    const east = makePocket('east', 0, 179);
    const west = makePocket('west', 1, -179);
    const offHorizon = makePocket('off-horizon', 0, 160);
    const result = query(
      buildIndex([east, west, offHorizon]),
      [east.pocketId, west.pocketId, offHorizon.pocketId],
      3,
      splitGlobeViewport(),
      { ...TEST_CONTEXT, 'mapMode': '3d', 'viewportKey': 'globe-split-antimeridian' }
    );

    const cellIds = new Set(result.cells.map((cell) => { return cell.cellId; }));
    assert.equal(result.cells.length, 2);
    assert.ok(cellIds.has(Geohash.encode(east.lat, east.lng, 3)));
    assert.ok(cellIds.has(Geohash.encode(west.lat, west.lng, 3)));
    assert.equal(cellIds.has(Geohash.encode(offHorizon.lat, offHorizon.lng, 3)), false);
  });

  it('includes polar globe-visible cells while excluding lower-latitude off-viewport cells', () => {
    const polar = makePocket('polar', 85, 30);
    const offViewport = makePocket('off-viewport', 60, 30);
    const result = query(
      buildIndex([polar, offViewport]),
      [polar.pocketId, offViewport.pocketId],
      3,
      northPoleGlobeViewport(),
      { ...TEST_CONTEXT, 'mapMode': '3d', 'viewportKey': 'globe-north-pole' }
    );

    assert.equal(result.cells.length, 1);
    assert.equal(result.cells[0]?.cellId, Geohash.encode(polar.lat, polar.lng, 3));
  });

  it('returns an empty cells array when no requested pocket ids resolve', () => {
    const result = query(buildIndex([]), ['missing-pocket'], 3, WORLD_VIEWPORT);
    assert.deepEqual(result.cells, []);
  });
});
