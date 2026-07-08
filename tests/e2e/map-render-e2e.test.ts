/**
 * map-render-e2e.test.ts — end-to-end map-render invariant tests.
 *
 * Ingests real seeded bundles via the in-process worker and asserts the
 * geographic coordinate contract that drives map rendering:
 *
 *   1. Plottable-majority:  > 65% of pockets resolve to a real coordinate
 *      (geoType !== 'none'). The remaining ~18% have no resolvable geo and
 *      are correctly tagged 'none'.
 *
 *   2. Geographic spread:   Plottable pockets span ≥ 5 distinct rounded-degree
 *      coordinate pairs (country centroids + geohash cells map to unique
 *      locations). No single rounded coordinate accounts for > 50% of
 *      plottable pockets (no mass-collapse to one sentinel point).
 *
 *   3. Pure helper contract:  GeoFilter.partition() returns the plottable set
 *      (geoType !== 'none') and an unresolvable set (geoType === 'none').
 *      'none' pockets are NOT dropped from the raw input; they appear in
 *      the unresolvable partition and remain absent from the plottable one.
 *
 * Three seeds are tested. Worker state is cleared between seeds.
 *
 * Run: npx tsx --test tests/e2e/map-render-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { BasemapStyleMapType } from '../../src/app/map/BasemapStyleTheme.js';

import { BasemapStyleTheme } from '../../src/app/map/BasemapStyleTheme.js';
import { GeoFilter } from '../../src/app/map/GeoFilter.js';
import { GeohashLodLayerOrder } from '../../src/app/map/GeohashLodLayerOrder.js';
import { PlaybackFrameGate } from '../../src/app/map/PlaybackFrameGate.js';
import { MapRenderContext } from '../../src/interfaces/MapRenderContext.js';
import {
  buildInProcessTransport,
  ingestBundleWithPockets,
  sendClear
} from '../support/inProcessWorker.js';

// ── Test parameterisation ─────────────────────────────────────────────────────

const SEEDS = [1337, 42, 999] as const;
const INGEST_COUNT = 200;

// Thresholds driven by the brief's stated distribution (~82% plottable).
const MIN_PLOTTABLE_FRACTION = 0.65;
const MIN_DISTINCT_LOCATIONS = 5;
const MAX_SINGLE_COORD_FRACTION = 0.5;

// ── Coordinate key ────────────────────────────────────────────────────────────

type MockStyleLayerType = {
  readonly 'id': string;
};

function source(relativePath: string): string {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), 'utf8');
}

class MockBasemap {
  readonly #layers: MockStyleLayerType[];
  readonly #sources: Set<string>;
  readonly addedLayers: { readonly 'beforeId': string | undefined; readonly 'id': string }[] = [];
  readonly layoutWrites: { readonly 'layerId': string; readonly 'propertyName': string; readonly 'value': unknown }[] = [];
  readonly paintWrites: { readonly 'layerId': string; readonly 'propertyName': string; readonly 'value': unknown }[] = [];
  readonly zoomWrites: { readonly 'layerId': string; readonly 'maxZoom': number; readonly 'minZoom': number }[] = [];

  constructor(layers: readonly MockStyleLayerType[], sources: readonly string[]) {
    this.#layers = [...layers];
    this.#sources = new Set(sources);
  }

  addLayer: BasemapStyleMapType['addLayer'] = (layer, beforeId) => {
    const insertionIndex = beforeId === undefined
      ? -1
      : this.#layers.findIndex((entry) => { return entry.id === beforeId; });
    if (insertionIndex >= 0) {
      this.#layers.splice(insertionIndex, 0, { 'id': layer.id });
    } else {
      this.#layers.push({ 'id': layer.id });
    }
    this.addedLayers.push({ 'beforeId': beforeId, 'id': layer.id });
  };

  getLayer: BasemapStyleMapType['getLayer'] = (layerId) => {
    return this.#layers.find((layer) => { return layer.id === layerId; });
  };

  getSource: BasemapStyleMapType['getSource'] = (sourceId) => {
    return this.#sources.has(sourceId) ? { 'id': sourceId } : undefined;
  };

  getStyle: BasemapStyleMapType['getStyle'] = () => {
    return { 'layers': this.#layers };
  };

  setLayerZoomRange: BasemapStyleMapType['setLayerZoomRange'] = (layerId, minZoom, maxZoom) => {
    this.zoomWrites.push({ 'layerId': layerId, 'maxZoom': maxZoom, 'minZoom': minZoom });
  };

  setLayoutProperty: BasemapStyleMapType['setLayoutProperty'] = (layerId, propertyName, value) => {
    this.layoutWrites.push({ 'layerId': layerId, 'propertyName': propertyName, 'value': value });
  };

  setPaintProperty: BasemapStyleMapType['setPaintProperty'] = (layerId, propertyName, value) => {
    this.paintWrites.push({ 'layerId': layerId, 'propertyName': propertyName, 'value': value });
  };
}

/** Rounded to 1 degree — distinct country centroids and geohash cells
 *  are always at least 1 degree apart, giving a reliable location identity. */
function coordKey(p: Protocol.GeoSegmentMetricsType): string {
  return `${Math.round(p.lat)},${Math.round(p.lng)}`;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('map-render-e2e', () => {
  it('MapRenderContext.sameQueryContext requires the exact echoed request identity', () => {
    const context: Protocol.MapQueryContextType = {
      'datasetGeneration': 3,
      'dateWindowKey': 'occurredAtEpochMs|1704067200000|1711843200000',
      'filterKey': 'filters:country=US',
      'mapMode': '3d',
      'requestSeq': 11,
      'viewportKey': '3d|800x600|10|20|z3'
    };

    assert.equal(MapRenderContext.sameQueryContext(context, { ...context }), true);
    assert.equal(MapRenderContext.sameQueryContext(context, { ...context, 'requestSeq': 12 }), false);
    assert.equal(MapRenderContext.sameQueryContext(context, { ...context, 'viewportKey': '3d|800x600|10|21|z3' }), false);
    assert.equal(MapRenderContext.sameQueryContext(context, { ...context, 'datasetGeneration': 4 }), false);
  });

  it('GeoFilter.partition correctly separates plottable from none without mutating source', () => {
    // Pure unit check — no worker needed.
    const base: Protocol.GeoSegmentMetricsType = {
      'campaignIds': [],
      'count': 1,
      'country': 'US',
      'daypart': null,
      'device': null,
      'geoType': 'derived',
      'geohashCell': 'abcd',
      'lat': 40,
      'lng': -74,
      'offer': null,
      'page': null,
      'pocketId': 'test-derived',
      'sampleIris': [],
      'score': 0.5,
      'source': 'everflow',
      'sourceRows': [],
      'tier': 'scale'
    };
    const noneP: Protocol.GeoSegmentMetricsType = {
      ...base,
      'geoType': 'none',
      'geohashCell': '0000',
      'lat': 0,
      'lng': 0,
      'pocketId': 'test-none'
    };
    const inferred: Protocol.GeoSegmentMetricsType = {
      ...base,
      'geoType': 'inferred',
      'pocketId': 'test-inferred'
    };

    const all = [base, noneP, inferred];
    const { plottable, unresolvable } = GeoFilter.partition(all);

    // Source array unchanged.
    assert.equal(all.length, 3, 'raw input unchanged after partitioning');
    assert.ok(all.some((p) => { return p.geoType === 'none'; }), 'none pocket present in source');

    // Plottable set: 2 pockets, no 'none'.
    assert.equal(plottable.length, 2, 'plottable set has 2 pockets');
    assert.ok(plottable.every((p) => { return p.geoType === 'derived' || p.geoType === 'inferred' || p.geoType === 'provided'; }));

    // Unresolvable set: 1 pocket with geoType 'none'.
    assert.equal(unresolvable.length, 1, 'unresolvable set has 1 pocket');
    const unresolvablePocket = unresolvable[0];
    assert.ok(unresolvablePocket !== undefined);
    assert.equal(unresolvablePocket.pocketId, 'test-none');

    // Partition covers the whole input — nothing lost.
    assert.equal(plottable.length + unresolvable.length, all.length, 'partition is total');
  });

  it('geohash LOD overlay order renders all fills before all labels', () => {
    const ids = GeohashLodLayerOrder.resolve(1, 1).map((entry) => { return GeohashLodLayerOrder.layerId(entry); });

    assert.deepEqual(ids, [
      'geohash-lod-coarse',
      'geohash-lod-fine',
      'geohash-lod-coarse-label',
      'geohash-lod-fine-label'
    ]);
  });

  it('severity pulse is the final map attention overlay', () => {
    const leadoMap = source('src/app/map/LeadoMap.tsx');

    assert.match(leadoMap, /const overlayLayersRaw:[^=]+=\s*\[recordLayer, densityLayer, geohashLodLayers, pulseLayer\]/);
  });

  it('map geometry consumers use measured stage dimensions and resize observers', () => {
    const leadoMap = source('src/app/map/LeadoMap.tsx');
    const mapLibreCanvas = source('src/app/map/MapLibreCanvas.tsx');
    const mapLegend = source('src/app/map/MapLegend.tsx');
    const geohashLod = source('src/app/map/GeohashLodProjector.ts');
    const deckMapController = source('src/app/dpad/DeckMapController.ts');
    const deckGlobeController = source('src/app/dpad/DeckGlobeController.ts');

    assert.match(leadoMap, /getBoundingClientRect\(\)/);
    assert.match(leadoMap, /new ResizeObserver\(measure\)/);
    assert.match(leadoMap, /'height': stageSize\.height/);
    assert.match(leadoMap, /'width': stageSize\.width/);
    assert.match(leadoMap, /stageSizeRef\.current/);
    assert.doesNotMatch(leadoMap, /window\.inner(?:Width|Height)/);

    assert.match(mapLibreCanvas, /new ResizeObserver/);
    assert.match(mapLibreCanvas, /map\.resize\(\)/);

    assert.match(mapLegend, /parentElement\?\.getBoundingClientRect\(\)\.height/);
    assert.match(mapLegend, /new ResizeObserver\(measure\)/);
    assert.doesNotMatch(mapLegend, /window\.innerHeight/);

    assert.match(geohashLod, /viewport: Protocol\.MapViewportGeometryType/);
    assert.doesNotMatch(geohashLod, /window\.inner(?:Width|Height)/);

    assert.match(deckMapController, /#getViewportSize/);
    assert.match(deckMapController, /this\.#getViewportSize\(\)/);
    assert.match(deckGlobeController, /#getViewportSize/);
    assert.match(deckGlobeController, /this\.#getViewportSize\(\)/);
  });

  it('BasemapStyleTheme inserts relief without requiring a park layer', () => {
    const map = new MockBasemap(
      [
        { 'id': 'background' },
        { 'id': 'water' },
        { 'id': 'label_country_1' }
      ],
      ['ne2_shaded']
    );

    BasemapStyleTheme.applyToMap(map, null);

    assert.deepEqual(map.addedLayers, [{ 'beforeId': 'water', 'id': 'relief_shaded' }]);
    assert.ok(map.paintWrites.some((write) => {
      return write.layerId === 'relief_shaded' && write.propertyName === 'raster-opacity';
    }));
    assert.ok(map.layoutWrites.some((write) => {
      return write.layerId === 'relief_shaded' && write.propertyName === 'visibility' && write.value === 'visible';
    }));
  });

  it('camera commands stay queued until a stage controller is active', () => {
    const mainStage = source('src/app/stage/MainStage.tsx');

    assert.match(mainStage, /pendingCameraCommandRef = useRef<typeof cameraCommand>\(null\)/);
    assert.match(mainStage, /pendingCameraCommandRef\.current = cameraCommandRef\.current/);
    assert.match(mainStage, /const ctrl = stageControllerRef\.current\?\.active\(\)/);
    assert.match(mainStage, /rafId = requestAnimationFrame\(flush\)/);
    assert.match(mainStage, /CAMERA_ACTIONS\[command\.action\]\(ctrl\)/);
    assert.match(mainStage, /pendingCameraCommandRef\.current\?\.nonce === command\.nonce/);
    assert.match(mainStage, /pendingCameraCommandRef\.current = null/);
  });

  it('playback animation state publication is throttled below rAF cadence', () => {
    const playbackHook = source('src/app/map/usePlaybackController.ts');

    assert.equal(PlaybackFrameGate.shouldPublish(1049, 1000), false);
    assert.equal(PlaybackFrameGate.shouldPublish(1050, 1000), true);
    assert.equal(PlaybackFrameGate.shouldPublish(1100, 1000), true);
    assert.match(playbackHook, /PlaybackFrameGate\.shouldPublish\(nowRealMs, lastStatePublishRealMsRef\.current\)/);
    assert.match(playbackHook, /lastStatePublishRealMsRef\.current = nowRealMs/);
  });

  it('heatmap source remains raw while marker nodes use grouped display pockets', () => {
    const leadoMap = source('src/app/map/LeadoMap.tsx');
    const layerFactory = source('src/app/map/LeadoLayerFactory.ts');

    assert.match(leadoMap, /const plottablePockets = useMemo\(\s*\(\) => \{ const result = GeoFilter\.partition\(displayPockets\)\.plottable; return result; \}/);
    assert.match(leadoMap, /const heatmapPockets = useMemo\(\s*\(\) => \{ const result = GeoFilter\.partition\(pockets\)\.plottable; return result; \}/);
    assert.match(layerFactory, /'heatmapPockets': PocketType\[\];/);
    assert.match(layerFactory, /LeadoLayerFactory\.heatmap\(args\.heatmapPockets, pal, args\.renderBasemap\)/);
  });

  it('heatmap semantics are explicit and the retired pre-bake path is absent', () => {
    const layerFactory = source('src/app/map/LeadoLayerFactory.ts');
    const mapLegend = source('src/app/map/MapLegend.tsx');

    assert.match(layerFactory, /'id': 'heat-scale'/);
    assert.match(layerFactory, /'id': 'heat-poison'/);
    assert.match(mapLegend, /Density — independent scale and poison ramps/);
    assert.doesNotMatch(layerFactory, /HeatmapBaker/);
  });

  for (const seed of SEEDS) {
    describe(`seed=${seed}`, () => {
      it('plottable majority, geographic spread, no sentinel collapse', async () => {
        const transport = await buildInProcessTransport();

        // Clear prior state so each seed runs in isolation.
        await sendClear(transport);

        const pockets = await ingestBundleWithPockets(transport, {
          'count': INGEST_COUNT,
          'seed': seed
        });

        assert.ok(pockets.length > 0, `seed=${seed}: expected pockets`);

        // ── 1. GeoFilter.partition contract ──────────────────────────────────

        const { plottable, unresolvable } = GeoFilter.partition(pockets);

        // Partition is total and disjoint — raw pockets are untouched.
        assert.equal(
          plottable.length + unresolvable.length,
          pockets.length,
          'partition covers all pockets without loss'
        );

        // Every none pocket is exclusively in the unresolvable set.
        const nonePocketIds = new Set(unresolvable.map((p) => { return p.pocketId; }));
        for (const p of pockets) {
          if (p.geoType === 'none') {
            assert.ok(
              nonePocketIds.has(p.pocketId),
              `none pocket ${p.pocketId} must appear in unresolvable, not plottable`
            );
          }
        }

        // ── 2. Plottable majority ─────────────────────────────────────────────

        const plottableFraction = plottable.length / pockets.length;
        assert.ok(
          plottableFraction > MIN_PLOTTABLE_FRACTION,
          `seed=${seed}: only ${(plottableFraction * 100).toFixed(1)}% plottable, expected > ${MIN_PLOTTABLE_FRACTION * 100}%`
        );

        // ── 3. Finite coordinates ─────────────────────────────────────────────

        for (const p of plottable) {
          assert.ok(
            isFinite(p.lat) && isFinite(p.lng),
            `seed=${seed}: plottable pocket ${p.pocketId} has non-finite coord (${p.lat},${p.lng})`
          );
        }

        // ── 4. Geographic spread — distinct locations ─────────────────────────

        const locationCounts = new Map<string, number>();
        for (const p of plottable) {
          const key = coordKey(p);
          locationCounts.set(key, (locationCounts.get(key) ?? 0) + 1);
        }

        const distinctLocations = locationCounts.size;
        assert.ok(
          distinctLocations >= MIN_DISTINCT_LOCATIONS,
          `seed=${seed}: only ${distinctLocations} distinct locations, expected ≥ ${MIN_DISTINCT_LOCATIONS}`
        );

        // ── 5. No single coord dominates (sentinel-collapse check) ────────────

        const maxCount = Math.max(...locationCounts.values());
        const maxFraction = maxCount / plottable.length;
        assert.ok(
          maxFraction <= MAX_SINGLE_COORD_FRACTION,
          `seed=${seed}: single coordinate holds ${(maxFraction * 100).toFixed(1)}% of plottable pockets, expected ≤ ${MAX_SINGLE_COORD_FRACTION * 100}%`
        );
      });
    });
  }
});
