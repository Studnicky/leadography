/**
 * map-lod-e2e.test.ts — coverage for the two map features added on top of
 * the F-LOD-1 pocket LOD ladder:
 *
 *   1. The record-level LOD tier (`records:viewport` / `ViewportRecordsCap`) —
 *      individual records for the pockets visible at high zoom, windowed and
 *      cap-honest.
 *   2. Campaign-association arcs (`arcs:associations`) — pocket-pair arcs
 *      driven by shared campaign click traffic, replacing the prior pure
 *      spatial-proximity arcs.
 *
 * `ViewportRecordsCap` is pure and unit-tested directly (no ingest needed).
 * `records:viewport` and `arcs:associations` are driven through the REAL
 * worker.ts wiring via the in-process harness (a real ingest, then real
 * query messages) — no mocks, no stubs.
 *
 * The everflow+meta / seed=424242 / count=300 fixture below is the SAME
 * known-good cross-platform-campaign pairing `cross-upload-attribution-e2e.test.ts`
 * (F-LIVE-1) already proves produces nonzero attributed spend across more
 * than one geo cell for a shared campaignId — exactly the condition
 * `arcs:associations` needs to produce a real, non-empty association set.
 *
 * Run: npx tsx --test tests/e2e/map-lod-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { ArcAssociationIndex } from '../../src/orchestration/ArcAssociationIndex.js';
import { MapQueryIndex } from '../../src/orchestration/MapQueryIndex.js';
import { ViewportRecordsCap } from '../../src/orchestration/ViewportRecordsCap.js';
import { buildInProcessTransport, buildQueryClient, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

const LOD_CONTEXT: Protocol.MapQueryContextType = {
  'datasetGeneration': 1,
  'dateWindowKey': 'none',
  'filterKey': 'none',
  'mapMode': '2d',
  'requestSeq': 1,
  'viewportKey': 'test'
};

const LOD_VIEWPORT: Protocol.MapViewportGeometryType = {
  'height': 1000,
  'key': '2d|1400|1000|-90.000000|90.000000|0.000000|-180.000000:180.000000',
  'latMax': 90,
  'latMin': -90,
  'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
  'mode': '2d',
  'normalizedCenterLng': 0,
  'strategy': 'mercator-bbox',
  'width': 1400
};

// ── ViewportRecordsCap — cap-honesty contract, pure, no ingest needed ────────

function makeSyntheticPoint(id: string): Protocol.RecordPointType {
  return {
    'campaign': null,
    'id': id,
    'lat': 0,
    'lng': 0,
    'occurredAtUtc': null,
    'source': null,
    'tier': 'uncertain'
  };
}

function makePocket(pocketId: string): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 2,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': 'dr5',
    'lat': 40,
    'lng': -74,
    'offer': null,
    'page': null,
    'pocketId': pocketId,
    'sampleIris': [],
    'score': 0.5,
    'source': null,
    'sourceRows': [],
    'tier': 'watchlist'
  };
}

function makeRecord(id: number, lat: number, lng: number): Record<string, unknown> {
  return {
    'latitude': lat,
    'longitude': lng,
    'occurredAtEpochMs': 1_714_521_600_000,
    'occurredAtUtc': '2024-05-01T00:00:00.000Z',
    'sourceFileId': 'fixture',
    'sourceRowNumber': id
  };
}

test('ViewportRecordsCap.apply returns every point uncapped when under the cap', () => {
  const points = Array.from({ 'length': 42 }, (_, i) => { return makeSyntheticPoint(`r-${i}`); });
  const windowed = ViewportRecordsCap.apply(points);
  assert.equal(windowed.total, 42);
  assert.equal(windowed.returned, 42);
  assert.equal(windowed.points.length, 42);
});

test('ViewportRecordsCap.apply windows to the cap and reports the full total honestly', () => {
  const points = Array.from({ 'length': 5_137 }, (_, i) => { return makeSyntheticPoint(`r-${i}`); });
  const windowed = ViewportRecordsCap.apply(points);
  assert.equal(windowed.total, 5_137, 'total must reflect the FULL uncapped match count, never silently dropped');
  assert.equal(windowed.returned, 5_000, 'returned must be windowed to the cap');
  assert.ok(windowed.returned < windowed.total, 'a capped response must be honestly distinguishable from a complete one');
  assert.equal(windowed.points.length, 5_000);
});

test('MapQueryIndex.viewportRecords filters scoped records by viewport geometry', () => {
  const pocket = makePocket('geo:fixture');
  const index = MapQueryIndex.build({
    'projections': new Map([[pocket.pocketId, pocket]]),
    'sampleRecordsByPocket': new Map([[pocket.pocketId, [
      makeRecord(1, 40.1, -74.1),
      makeRecord(2, 51.5, -0.1)
    ]]])
  });
  const result = index.viewportRecords({
    'dateField': 'occurredAtEpochMs',
    'dateWindow': null,
    'pocketIds': [pocket.pocketId],
    'viewport': {
      ...LOD_VIEWPORT,
      'key': 'us-northeast',
      'latMax': 45,
      'latMin': 35,
      'lngIntervals': [{ 'maxLng': -70, 'minLng': -80 }]
    }
  });

  assert.equal(result.total, 1);
  assert.equal(result.returned, 1);
  assert.equal(result.points[0]?.lat, 40.1);
  assert.equal(result.points[0]?.lng, -74.1);
});

// ── records:viewport — real ingest → real graph decode ───────────────────────

test('records:viewport returns the individual records for a real geohash pocket, uncapped and honest', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const queryClient = buildQueryClient(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 150, 'seed': 20260702 });
  const geoPocket = pockets.find((p) => { return p.count > 0 && p.geohashCell !== '000'; });
  assert.ok(geoPocket !== undefined, 'ingest must produce at least one real (non-sentinel) geo pocket');
  const pocket = geoPocket!;

  const result = await queryClient.viewportRecords({
    'context': LOD_CONTEXT,
    'dateWindow': null,
    'scope': {
      'kind': 'pocket',
      'pocketId': pocket.pocketId
    },
    'viewport': LOD_VIEWPORT
  });

  assert.ok(result.total > 0, 'a non-empty pocket must reconstruct at least one individual record from the graph');
  assert.ok(result.total <= pocket.count, "reconstructed record count must never exceed the pocket's own fold count");
  assert.equal(result.returned, result.points.length);
  assert.equal(result.returned, result.total, 'a small ingest must stay under the cap — returned must equal total');

  const seenIds = new Set<string>();
  for (const point of result.points) {
    assert.ok(!seenIds.has(point.id), 'every returned record id must be unique');
    seenIds.add(point.id);
    assert.equal(point.tier, pocket.tier, "every record inherits its owning pocket's tier");
    assert.ok(Number.isFinite(point.lat) && Number.isFinite(point.lng), 'every returned record must carry a real finite coordinate');
  }
});

test('records:viewport for an unknown pocketId returns an honest empty result, not an error', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const queryClient = buildQueryClient(transport);
  await ingestBundleWithPockets(transport, { 'count': 30, 'seed': 777 });

  const result = await queryClient.viewportRecords({
    'context': LOD_CONTEXT,
    'dateWindow': null,
    'scope': {
      'kind': 'pocket',
      'pocketId': 'not-a-real-pocket-id'
    },
    'viewport': LOD_VIEWPORT
  });
  assert.equal(result.total, 0);
  assert.equal(result.returned, 0);
  assert.deepEqual(result.points, []);
});

// ── arcs:associations — real ingest with a spend+click platform pair ────────

test('arcs:associations returns pocket-pair arcs consistent with generated campaigns', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const queryClient = buildQueryClient(transport);

  // everflow (affiliate clicks, real geo) + meta (ad spend, campaign/day-level) —
  // the same seed=424242/count=300 pairing cross-upload-attribution-e2e.test.ts
  // (F-LIVE-1) already proves produces nonzero attributed spend split across
  // more than one geo cell for a shared campaignId.
  const pockets = await ingestBundleWithPockets(transport, { 'count': 300, 'seed': 424242 });
  const realPocketIds = new Set(pockets.map((p) => { const result = p.pocketId; return result; }));

  const result = await queryClient.arcAssociations({ 'context': LOD_CONTEXT });

  assert.ok(
    result.associations.length > 0,
    'the everflow+meta shared-campaign fixture must produce at least one real association arc'
  );
  assert.equal(result.summary.returned, result.associations.length);
  assert.ok(result.summary.candidateCount >= result.summary.returned);
  assert.ok(result.summary.omittedCandidateCount >= 0);

  const seenPairs = new Set<string>();
  for (const assoc of result.associations) {
    assert.notEqual(assoc.aPocketId, assoc.bPocketId, 'an association never joins a pocket to itself');
    assert.ok(assoc.weight > 0, 'an association weight must be a positive shared-click count');
    assert.ok(realPocketIds.has(assoc.aPocketId), 'aPocketId must be a real pocket from this session');
    assert.ok(realPocketIds.has(assoc.bPocketId), 'bPocketId must be a real pocket from this session');
    const pairKey = assoc.aPocketId < assoc.bPocketId
      ? `${assoc.aPocketId}|${assoc.bPocketId}`
      : `${assoc.bPocketId}|${assoc.aPocketId}`;
    assert.ok(!seenPairs.has(pairKey), 'each pocket pair must appear at most once, weight already summed across shared campaigns');
    seenPairs.add(pairKey);
  }
});

test('arcs:associations renders empty (not a fabricated proximity fallback) with no ingest at all', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const queryClient = buildQueryClient(transport);

  const result = await queryClient.arcAssociations({ 'context': LOD_CONTEXT });
  assert.deepEqual(result.associations, [], 'a freshly-cleared session with no data must report zero associations, never a fabricated link');
  assert.equal(result.summary.returned, 0);
  assert.equal(result.summary.candidateCount, 0);
  assert.equal(result.summary.omittedCandidateCount, 0);
});

test('ArcAssociationIndex bounds high-fanout campaigns and reports omitted candidates', () => {
  const campaignCellClicks: Record<string, Record<string, number>> = {};
  for (let index = 0; index < 2_000; index += 1) {
    campaignCellClicks[`pocket-${index.toString().padStart(4, '0')}`] = { 'campaign-hot': 2_000 - index };
  }

  const result = ArcAssociationIndex.build({
    'campaignAcc': { 'campaignCellClicks': campaignCellClicks, 'campaignSpend': {} },
    'maxAssociations': 128,
    'maxPairsPerCampaign': 256,
    'maxPocketsPerCampaign': 64
  });

  assert.equal(result.associations.length, 128);
  assert.equal(result.summary.returned, 128);
  assert.equal(result.summary.maxAssociations, 128);
  assert.equal(result.summary.maxPairsPerCampaign, 256);
  assert.equal(result.summary.maxPocketsPerCampaign, 64);
  assert.equal(result.summary.truncatedCampaignCount, 1);
  assert.ok(result.summary.candidateCount > result.summary.returned);
  assert.ok(result.summary.omittedCandidateCount > 0);
});

test('map query budgets stay bounded on a larger fixture', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const queryClient = buildQueryClient(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 400, 'seed': 20260706 });
  const pocketIds = pockets.slice(0, 75).map((p) => { return p.pocketId; });
  const viewport: Protocol.MapViewportGeometryType = {
    'height': 1000,
    'key': '2d|1400|1000|-90.000000|90.000000|0.000000|-180.000000:180.000000',
    'latMax': 90,
    'latMin': -90,
    'lngIntervals': [{ 'maxLng': 180, 'minLng': -180 }],
    'mode': '2d',
    'normalizedCenterLng': 0,
    'strategy': 'mercator-bbox',
    'width': 1400
  };
  const queryContext: Protocol.MapQueryContextType = {
    'datasetGeneration': 1,
    'dateWindowKey': 'none',
    'filterKey': 'none',
    'mapMode': '2d',
    'requestSeq': 1,
    'viewportKey': viewport.key
  };

  const geohashStart = performance.now();
  const geohashResult = await queryClient.geohashLod({
    'context': queryContext,
    'pocketIds': pocketIds,
    'precision': 2,
    'viewport': viewport
  });
  const geohashElapsedMs = performance.now() - geohashStart;

  const viewportStart = performance.now();
  const viewportResult = await queryClient.viewportRecords({
    'context': queryContext,
    'dateWindow': null,
    'scope': {
      'country': null,
      'device': null,
      'geo': null,
      'kind': 'pockets',
      'pocketIds': pocketIds,
      'projection': null,
      'source': null,
      'tier': null
    },
    'viewport': viewport
  });
  const viewportElapsedMs = performance.now() - viewportStart;

  const arcsStart = performance.now();
  const arcsResult = await queryClient.arcAssociations({ 'context': queryContext });
  const arcsElapsedMs = performance.now() - arcsStart;

  assert.ok(geohashResult.cells.length > 0, 'large fixture still returns geohash cells');
  assert.ok(viewportResult.total > 0, 'large fixture still returns viewport records');
  assert.ok(arcsResult.associations.length > 0, 'large fixture still returns associations');
  assert.equal(arcsResult.summary.returned, arcsResult.associations.length);
  assert.ok(geohashElapsedMs < 12_000, `geohash LOD query stayed within budget (${geohashElapsedMs.toFixed(1)} ms)`);
  assert.ok(viewportElapsedMs < 12_000, `viewport record query stayed within budget (${viewportElapsedMs.toFixed(1)} ms)`);
  assert.ok(arcsElapsedMs < 12_000, `arc association query stayed within budget (${arcsElapsedMs.toFixed(1)} ms)`);
});
