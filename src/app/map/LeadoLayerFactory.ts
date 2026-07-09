import type { Color, Layer, PickingInfo } from '@deck.gl/core';
import type { ArcLayerProps, GeoJsonLayerProps, ScatterplotLayerProps, TextLayerProps } from '@deck.gl/layers';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';

import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { TripsLayer } from '@deck.gl/geo-layers';
import { ArcLayer, BitmapLayer, GeoJsonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';

import type { MapLayerVisibilityType } from '../machine/MapLayerVisibilityType.js';
import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';

import { AccessibleMapGraphColor } from '../theme/AccessibleMapGraphColor.js';
import { CountryGeoIndex } from './CountryGeoIndex.js';
import { EarthHueRotateExtension } from './EarthHueRotateExtension.js';
import { GeohashLodLayerOrder } from './GeohashLodLayerOrder.js';
import { MapPaletteRoles } from './MapPaletteRoles.js';
import { MapRenderPerformancePolicy } from './MapRenderPerformancePolicy.js';
import { PocketGrouping } from './PocketGrouping.js';
import { TimelineHelpers } from './TimelineHelpers.js';

// ── Layer data shapes (module-private) ────────────────────────────────────────

/** `TripsLayer` datum shape — the caller pre-shapes this once from `Protocol.TripPathType[]` and reuses it across every animation frame (only `currentTime` changes per frame, not this array). */
type TripDatumType = {
  'path': [number, number][];
  'timestamps': number[];
};

/** One campaign-association arc, resolved to endpoint coordinates. `weight` is normalized to [0, 1] (of the batch's max weight) for alpha/width modulation. */
type ArcDatumType = {
  'sourcePosition': [number, number];
  'targetPosition': [number, number];
  'weight': number;
};

type PocketType = Protocol.GeoSegmentMetricsType;

type GeohashLodLevelType = 'coarse' | 'fine';

type GeohashLodLayerPairType = {
  readonly 'fill': Layer;
  readonly 'label': Layer;
};

/** Timeline centroid burst-fade datum shape — the caller pre-shapes this once from `Protocol.TimelineBucketType[]` and reuses it across every animation frame (only `animTimeMs` changes per frame, not this array). */
type TimelineCentroidDatumType = {
  'centroid': Protocol.TimelineCentroidType;
  'tMs': number;
};

const EMPTY_DYNAMIC_LAYERS: Layer[] = [];

// ── Constants ─────────────────────────────────────────────────────────────────

// Level-of-detail sizing. radiusUnits 'meters' means the node scales with zoom;
// the min/max pixel clamp keeps it visible when zoomed far out and capped when
// zoomed in — the inverse-proportionate LOD the map needs at every zoom.
const NODE_MIN_PIXELS = 3;
const NODE_MAX_PIXELS = 42;
const NODE_RADIUS_METERS_PER_SQRT = 9000;

const HIGHLIGHT_MIN_PIXELS = 10;
const HIGHLIGHT_RADIUS_PAD_PIXELS = 6;
const HIGHLIGHT_LINE_WIDTH_PIXELS = 2;
// Fallback used only when palette is null or missing the 'ring' role
// (same convention as FALLBACK_TIER below).
const HIGHLIGHT_COLOR: Color = [255, 255, 255, 230];

// Country selection fill (F-geo-select) — a gentle wash, not a bright
// overlay: low enough alpha that pocket markers/relief texture underneath
// stay the visual focus, with the border stroke (full alpha, unchanged)
// carrying the actual "this is selected" signal.
const COUNTRY_SELECTION_FILL_ALPHA = 40;
const COUNTRY_SELECTION_LINE_WIDTH_PIXELS = 2;
const TRANSPARENT: Color = [0, 0, 0, 0];

// Map markers use opaque fills so their WCAG contrast is testable against the
// map land/water tokens instead of depending on per-pixel alpha blending.
const NODE_FILL_ALPHA = 255;

// Windowed pocket density (F-map date-range slider) — pocket-granularity LOD,
// same neighborhood as NODE_MIN_PIXELS/NODE_MAX_PIXELS rather than the smaller
// record-point constants, since a density cell is a geohash-3 aggregate.
const DENSITY_MIN_PIXELS = 3;
const DENSITY_MAX_PIXELS = 40;
const DENSITY_RADIUS_METERS_PER_LOG = 6000;
// densityNodes()'s fill resolves via MapPaletteRoles.density(), a cool
// blue-gray hue deliberately outside the tier hue set (red/green/orange/
// yellow, see FALLBACK_TIER) — this is a count-only cell with no tier, and
// must never be mistaken for a tier-scored orb.

// Geohash-precision LOD cells (flomap.net "Submission Cells" treatment) —
// precision-2 (coarse, ~1,250×625 km) cells are geographically much larger
// than precision-4 (fine, ~39×19.5 km) cells, so each level gets its own
// meters-per-log scale and pixel clamp rather than sharing DENSITY_* above.
const GEOHASH_LOD_COARSE_RADIUS_METERS_PER_LOG = 40_000;
const GEOHASH_LOD_COARSE_MIN_PIXELS = 8;
const GEOHASH_LOD_COARSE_MAX_PIXELS = 70;
const GEOHASH_LOD_FINE_RADIUS_METERS_PER_LOG = 4_000;
const GEOHASH_LOD_FINE_MIN_PIXELS = 4;
const GEOHASH_LOD_FINE_MAX_PIXELS = 36;
const GEOHASH_LOD_LABEL_SIZE_PX = 12;

// Record-level LOD tier (F-map-lod-1) — individual record points render smaller
// than pocket-aggregate nodes so the two tiers are visually distinct even when
// both could theoretically render at the same zoom.
const RECORD_POINT_MIN_PIXELS = 2;
const RECORD_POINT_MAX_PIXELS = 10;
const RECORD_POINT_RADIUS_METERS = 4000;

// Association-arc alpha/width modulation range (F-map-lod-2). A weight of 0
// (the batch's weakest association) still reads faintly; a weight of 1 (the
// strongest) is fully visible without overwhelming the basemap.
const ARC_ALPHA_MIN = 30;
const ARC_ALPHA_MAX = 190;
const ARC_WIDTH_MIN = 1;
const ARC_WIDTH_MAX = 4;
const ARC_HEIGHT = 0.15;

// Fallback constants used when palette is null or missing a key.
const FALLBACK_TIER: Record<Protocol.LeadTierType, Color> = {
  'poison': [220, 50, 50, 235],
  'scale': [0, 200, 120, 235],
  'uncertain': [255, 150, 40, 235],
  'watchlist': [255, 205, 60, 235]
};
/** Tier base or faint color from palette with FALLBACK_TIER fallback. */
function nodeFill(pocket: PocketType, palette: PaletteArtifactType['rgba']): Color {
  const tierKey: Record<Protocol.LeadTierType, string> = {
    'poison': 'tier-poison-base',
    'scale': 'tier-scale-base',
    'uncertain': 'tier-uncertain-base',
    'watchlist': 'tier-watchlist-base'
  };
  const faintKey: Record<Protocol.LeadTierType, string> = {
    'poison': 'tier-poison-faint',
    'scale': 'tier-scale-faint',
    'uncertain': 'tier-uncertain-faint',
    'watchlist': 'tier-watchlist-faint'
  };
  const key = pocket.geoType === 'inferred' ? faintKey[pocket.tier] : tierKey[pocket.tier];
  return palette[key] ?? FALLBACK_TIER[pocket.tier];
}

function accessibleTierColors(palette: PaletteArtifactType['rgba'] | null): Record<Protocol.LeadTierType, Color> {
  const pal = palette ?? {};
  const backgrounds = AccessibleMapGraphColor.mapBackgrounds(palette);
  const tiers: readonly Protocol.LeadTierType[] = ['scale', 'watchlist', 'uncertain', 'poison'];
  const colors = AccessibleMapGraphColor.sequence(tiers.map((tier) => {
    const result = pal[`tier-${tier}-base`] ?? FALLBACK_TIER[tier];
    return result;
  }), backgrounds);
  return {
    'poison': colors[3] ?? FALLBACK_TIER.poison,
    'scale': colors[0] ?? FALLBACK_TIER.scale,
    'uncertain': colors[2] ?? FALLBACK_TIER.uncertain,
    'watchlist': colors[1] ?? FALLBACK_TIER.watchlist
  };
}

/** Tier base color from palette with FALLBACK_TIER fallback. */
function tierColor(tier: Protocol.LeadTierType, palette: PaletteArtifactType['rgba'] | null): Color {
  const colors = accessibleTierColors(palette);
  return colors[tier];
}

// Real equirectangular Earth composite (NASA "Blue Marble" derivative,
// public domain — see public/textures/earth-equirect.jpg's provenance),
// textured onto the whole sphere by `basemap()`'s BitmapLayer.
const EARTH_TEXTURE_URL = '/textures/earth-equirect.jpg';
const EARTH_TEXTURE_BOUNDS: [number, number, number, number] = [-180, -90, 180, 90];

// The texture's own characteristic LAND hue, measured the same way
// BasemapStyleTheme.ts's RELIEF_BASELINE_HUE_DEG was: sampled real pixels
// (every 4th, converted to HSL, circular mean over pixels with real
// saturation (>0.05) and non-extreme lightness (0.1-0.95) to exclude
// near-white ice/cloud and near-black shadow noise) from three real land
// regions of the actual downloaded image — Rockies/Great Plains (67.1°,
// n=8326), Sahara desert (41.9°, n=12784), Amazon rainforest (86.3°,
// n=6089) — then a sample-count-weighted circular mean across all three.
// Unlike `ne2_shaded`'s single-tone relief shading (whose two samples landed
// within 2.5° of each other), a real photographic composite's land hue
// genuinely varies 42-86° across biomes; this is the best single
// representative value, not a tight measurement — documented honestly rather
// than implying more precision than a real Earth photo has.
const EARTH_TEXTURE_BASELINE_HUE_DEG = 59.5;
const EARTH_HUE_ROTATE_EXTENSION = new EarthHueRotateExtension();

/** Extract the R, G, B components from a Color, defaulting to 0 if undefined. */
function rgbOf(c: Color): readonly [number, number, number] {
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
}

/** `color`'s RGB with its alpha channel replaced by `alpha` — used to force the flat translucent fill alpha independent of whatever alpha a palette role carries. */
function withAlpha(color: Color, alpha: number): Color {
  return [color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, alpha];
}

// ── LeadoLayerFactory ─────────────────────────────────────────────────────────

export class LeadoLayerFactory {
  /**
   * The layers whose construction cost does NOT depend on per-frame playback
   * time, the current selection, or the drilldown scope (F-PERF-2) —
   * basemap, heatmap, arcs, nodes. Callers memoize this on `[pockets,
   * palette, layerVisibility, associations, pocketLookup]` — deliberately
   * NOT `selectedPocketId`/`drilldownMapScope`, which change far more often
   * (every pocket click / every drilldown result) than the underlying
   * dataset. `highlight()` and `drilldownScopeLayer()` are separate,
   * independently-memoized calls at the call site instead, so selecting a
   * pocket rebuilds only the highlight ring's layer, not a whole fresh
   * `pockets`/heatmap/arc data array that would force deck.gl to re-upload
   * every pocket's GPU attributes. `pockets` must already be geo-plottable
   * (`GeoFilter.partition(...).plottable`) — this method does not filter.
   */
  static buildBase(args: {
    /** Pocket-pair campaign-association arcs (F-map-lod-2) — see `arcs()`. */
    'associations': Protocol.ArcAssociationType[];
    'countryMesh': Feature<MultiLineString> | null;
    /** Raw, ungrouped pocket data for heatmap density. */
    'heatmapPockets': PocketType[];
    /** Legend "Encodings" tab toggle state (F-M-legend-2) — gates arcs/heatmap independently of whether their underlying data is present. */
    'layerVisibility': MapLayerVisibilityType;
    'palette': PaletteArtifactType['rgba'] | null;
    /**
     * pocketId → pocket lookup for arc endpoint resolution. Real (non-synthetic)
     * pockets only, already narrowed by the caller's tier/daypart filters —
     * distinct from `pockets` below, which may be LOD-grouped into synthetic
     * `grp:` aggregates that carry no resolvable real pocketId.
     */
    'pocketLookup': ReadonlyMap<string, PocketType>;
    /** Already geo-plottable (see this method's doc) — never raw/unfiltered pockets. */
    'pockets': PocketType[];
    'renderBasemap': boolean;
  }): Layer[] {
    const pal = args.palette ?? null;
    const layers: Layer[] = args.renderBasemap
      ? LeadoLayerFactory.basemap(args.countryMesh, pal)
      : [];
    if (args.layerVisibility.heatmap) {
      layers.push(...LeadoLayerFactory.heatmap(args.heatmapPockets, pal, args.renderBasemap));
    }
    if (args.layerVisibility.arcs) {
      layers.push(LeadoLayerFactory.arcs(args.associations, args.pocketLookup, pal));
    }
    layers.push(LeadoLayerFactory.nodes(args.pockets, pal));
    return layers;
  }

  /**
   * The layers that genuinely need the per-frame playback clock (F-PERF-2) —
   * the trips animation and the timeline centroid burst-fade. Takes
   * pre-shaped `tripsData`/`timelineData` rather than raw domain arrays:
   * callers memoize those shapings on the underlying `trips`/`timeline`
   * reference, so this method's own per-frame Layer construction — which
   * callers intentionally do NOT memoize, since it must reflect
   * `currentTime`/`animTimeMs` every frame — never re-walks the full
   * trips/centroids list on every animation tick, only builds the (cheap)
   * Layer prop object.
   */
  static buildDynamic(args: {
    'animTimeMs': number;
    'currentTime': number;
    'palette': PaletteArtifactType['rgba'] | null;
    'timelineData': TimelineCentroidDatumType[] | null;
    'timelineRange': { 'maxMs': number; 'minMs': number } | null;
    'tripsData': TripDatumType[];
    'tripsVisible': boolean;
  }): Layer[] {
    const pal = args.palette ?? null;
    const layers: Layer[] = [];
    if (args.timelineData !== null && args.timelineRange !== null) {
      layers.push(LeadoLayerFactory.timelineCentroids(args.timelineData, args.animTimeMs, args.timelineRange, pal));
    }
    if (args.tripsVisible && args.tripsData.length > 0) {
      layers.push(LeadoLayerFactory.trips(args.tripsData, args.currentTime, pal));
    }
    return layers.length === 0 ? EMPTY_DYNAMIC_LAYERS : layers;
  }

  static trips(tripsData: TripDatumType[], currentTime: number, palette: PaletteArtifactType['rgba'] | null): Layer {
    return new TripsLayer<TripDatumType>({
      'currentTime': currentTime,
      'data': tripsData,
      'fadeTrail': true,
      'getColor': MapPaletteRoles.trips(palette),
      'getPath': (d) => { const result = d.path;
        return result; },
      'getTimestamps': (d) => { const result = d.timestamps;
        return result; },
      'getWidth': 2,
      'id': 'click-lead-trips',
      'trailLength': 3_600_000,
      'widthMinPixels': 1
    });
  }

  /**
   * Textured Earth sphere + country outlines — the `_GlobeView` (3D)
   * backdrop. The 2D map gets its basemap from real vector tiles
   * (`MapLibreCanvas.tsx`) instead; this deck-rendered fallback is for the
   * globe view only, which has no MapLibre equivalent (MapLibre's globe
   * projection is not yet combined with the deck overlay in this stack —
   * see LeadoMap.tsx).
   *
   * Land is a real equirectangular Earth image (`EARTH_TEXTURE_URL`, NASA
   * "Blue Marble" — public domain), not flat per-country fill: `BitmapLayer`
   * tessellates its `bounds` quad into `GlobeViewport.resolution`-sized cells
   * (10° by deck.gl's own default) before projecting, which is what lets one
   * whole-world raster curve correctly onto the sphere instead of rendering
   * as a flat disc — the same "one pre-baked texture on the sphere" technique
   * worldmonitor's globe.gl renderer uses, available here natively without
   * adopting a second rendering library. This also replaced the old
   * `SolidPolygonLayer` ocean fill + `GeoJsonLayer` land fill: rasterizing a
   * full set of country polygons every frame was real per-frame GPU cost this
   * texture no longer pays. An unfilled `GeoJsonLayer` over `countryMesh`
   * (a `MultiLineString` of shared borders, drawn for every country —
   * including the antimeridian-unsafe ones `WorldCountries.landPolygons`
   * excludes, since a stroked line has no interior to triangulate) still
   * draws crisp political borders on top, which the raster image alone
   * cannot provide.
   *
   * Tinted toward the live palette exactly like `BasemapStyleTheme.ts`'s 2D
   * relief layer: `EarthHueRotateExtension` reproduces MapLibre's
   * `raster-hue-rotate` HSL math for `BitmapLayer` (which has no native
   * equivalent), driven by the SAME `MapPaletteRoles.hueRotateDegTo` formula
   * and the SAME `MapPaletteRoles.land` token the 2D path reads — only the
   * baseline-hue constant differs, because it's intrinsic to this texture
   * asset (see `EARTH_TEXTURE_BASELINE_HUE_DEG`'s doc), not a second,
   * independently-computed approximation of "the theme's land color."
   */
  static basemap(
    countryMesh: Feature<MultiLineString> | null,
    palette: PaletteArtifactType['rgba'] | null
  ): Layer[] {
    const landLineColor = MapPaletteRoles.landLine(palette);
    const hueRotateDeg = MapPaletteRoles.hueRotateDegTo(MapPaletteRoles.land(palette), EARTH_TEXTURE_BASELINE_HUE_DEG);
    const earthTextureLayer = MapRenderPerformancePolicy.usesEarthTintShader(hueRotateDeg)
      ? new BitmapLayer<{ 'hueRotateDeg': number }>({
        'bounds': EARTH_TEXTURE_BOUNDS,
        'extensions': [EARTH_HUE_ROTATE_EXTENSION],
        'hueRotateDeg': hueRotateDeg,
        'id': 'basemap-earth-texture',
        'image': EARTH_TEXTURE_URL,
        'pickable': false
      })
      : new BitmapLayer({
        'bounds': EARTH_TEXTURE_BOUNDS,
        'id': 'basemap-earth-texture',
        'image': EARTH_TEXTURE_URL,
        'pickable': false
      });
    const layers: Layer[] = [earthTextureLayer];
    if (countryMesh !== null) {
      layers.push(new GeoJsonLayer<Feature<MultiLineString>>({
        'data': countryMesh,
        'filled': false,
        'getLineColor': landLineColor,
        'getLineWidth': 1,
        'id': 'basemap-land-line',
        // Bumped from 0.75 alongside BasemapStyleTheme's 2D boundary-weight
        // fix (same finding, same fix — borders present in the data but
        // reading as barely-there hairlines): parity with the 2D map's now
        // consistently-visible admin borders.
        'lineWidthMinPixels': 1.2,
        'pickable': false,
        'stroked': true
      }));
    }
    return layers;
  }

  /**
   * Country click-target (F-geo-select) — an invisible but pickable
   * `GeoJsonLayer` over every fill-safe country polygon (`countryPolygons`,
   * i.e. `WorldCountries.landPolygons` — the 3 antimeridian-unsafe countries
   * are excluded, same degraded-but-documented handling as `basemap()`'s own
   * land fill). Constant fully-transparent fill (not an accessor) so every
   * country's landmass is clickable — deck.gl's picking pass samples an
   * off-screen color buffer independent of visual alpha — without painting
   * anything; `countrySelectionHighlight` below renders the actual
   * fill+border for whichever countries are selected.
   */
  static countryHitArea(countryPolygons: FeatureCollection<Geometry> | null): Layer | null {
    if (countryPolygons === null) { return null; }
    const props: GeoJsonLayerProps<Feature<Geometry>> = {
      'data': countryPolygons,
      'filled': true,
      'getFillColor': TRANSPARENT,
      'id': 'country-hit-area',
      'pickable': true,
      'stroked': false
    };
    return new GeoJsonLayer(props);
  }

  /**
   * Country selection highlight (F-geo-select) — filled polygon + border
   * stroke for countries currently in `selectedCountries` (the same
   * `SharedDataFilterType.country` allow-list the Country dropdown edits —
   * one shared source of truth), mirroring `highlight()`'s own pattern of
   * filtering the DATA down to the selected subset rather than branching a
   * per-feature accessor color. Non-pickable — `countryHitArea` above is the
   * click target; this layer is presentation only. Renders nothing when no
   * country is selected.
   */
  static countrySelectionHighlight(
    countryPolygons: FeatureCollection<Geometry> | null,
    selectedCountries: ReadonlySet<string> | null,
    palette: PaletteArtifactType['rgba'] | null
  ): Layer | null {
    if (countryPolygons === null || selectedCountries === null || selectedCountries.size === 0) { return null; }
    const selectedFeatures = countryPolygons.features.filter((f) => {
      const a2 = CountryGeoIndex.alpha2Of(f);
      return a2 !== null && selectedCountries.has(a2);
    });
    if (selectedFeatures.length === 0) { return null; }
    const ringColor = palette?.['ring'] ?? HIGHLIGHT_COLOR;
    const [r, g, b] = rgbOf(ringColor);
    const props: GeoJsonLayerProps<Feature<Geometry>> = {
      'data': { 'features': selectedFeatures, 'type': 'FeatureCollection' },
      'filled': true,
      'getFillColor': [r, g, b, COUNTRY_SELECTION_FILL_ALPHA],
      'getLineColor': [r, g, b, 255],
      'getLineWidth': COUNTRY_SELECTION_LINE_WIDTH_PIXELS,
      'id': 'country-selection-highlight',
      'lineWidthMinPixels': COUNTRY_SELECTION_LINE_WIDTH_PIXELS,
      'lineWidthUnits': 'pixels',
      'pickable': false,
      'stroked': true
    };
    return new GeoJsonLayer(props);
  }

  /**
   * Per-frame GPU density heatmap driven directly by scored pockets.
   * Two HeatmapLayer instances: one for scale/uncertain/watchlist tiers (green)
   * and one for poison-tier pockets (red). HeatmapLayer aggregates in screen
   * space each frame — it projects correctly in both MapView (2D) and
   * _GlobeView (3D), unlike BitmapLayer whose Mercator bounds don't map onto
   * a sphere and whose ±90° lat values produce undefined Mercator coordinates.
   *
   * Each ramp's 3 color stops read the same `heat-scale-0..2`/`heat-poison-0..2`
   * roles the legend's gradient swatch reads (`MapLegend.tsx`'s `HEATMAP_SYMBOL`),
   * so the layer and the legend always agree; the alpha ramp (0/128/210) is
   * unchanged.
   */
  private static heatmap(
    pockets: PocketType[],
    palette: PaletteArtifactType['rgba'] | null,
    is3D: boolean
  ): Layer[] {
    if (pockets.length === 0) { return []; }
    const scale0 = rgbOf(palette?.['heat-scale-0'] ?? FALLBACK_TIER.scale);
    const scale1 = rgbOf(palette?.['heat-scale-1'] ?? FALLBACK_TIER.scale);
    const scale2 = rgbOf(palette?.['heat-scale-2'] ?? FALLBACK_TIER.scale);
    const poison0 = rgbOf(palette?.['heat-poison-0'] ?? FALLBACK_TIER.poison);
    const poison1 = rgbOf(palette?.['heat-poison-1'] ?? FALLBACK_TIER.poison);
    const poison2 = rgbOf(palette?.['heat-poison-2'] ?? FALLBACK_TIER.poison);
    const scalePockets = pockets.filter((p) => { return p.tier !== 'poison'; });
    const poisonPockets = pockets.filter((p) => { return p.tier === 'poison'; });
    const coarsen = (source: PocketType[]): PocketType[] => {
      if (!is3D || source.length < MapRenderPerformancePolicy.heatmap3dCoarsenThreshold) {
        return source;
      }
      return PocketGrouping.group(source, MapRenderPerformancePolicy.heatmap3dCoarsenPrecision);
    };
    const layers: Layer[] = [];
    const scaledHeatmapPockets = coarsen(scalePockets);
    const poisonedHeatmapPockets = coarsen(poisonPockets);
    if (scaledHeatmapPockets.length > 0) {
      layers.push(new HeatmapLayer<PocketType>({
        'colorRange': [[...scale0, 0], [...scale1, 128], [...scale2, 210]],
        'data': scaledHeatmapPockets,
        'getPosition': (d: PocketType) => { return [d.lng, d.lat]; },
        'getWeight': (d: PocketType) => { const result = Math.log1p(d.count);
          return result; },
        'id': 'heat-scale',
        'radiusPixels': 40
      }));
    }
    if (poisonedHeatmapPockets.length > 0) {
      layers.push(new HeatmapLayer<PocketType>({
        'colorRange': [[...poison0, 0], [...poison1, 128], [...poison2, 210]],
        'data': poisonedHeatmapPockets,
        'getPosition': (d: PocketType) => { return [d.lng, d.lat]; },
        'getWeight': (d: PocketType) => { const result = Math.log1p(d.count);
          return result; },
        'id': 'heat-poison',
        'radiusPixels': 40
      }));
    }
    return layers;
  }

  /**
   * Pocket nodes with pixel-clamped LOD. radiusUnits 'meters' + min/max pixels:
   * always visible when zoomed out, scaling up as the user zooms in. Inferred
   * geo is fainter so it never reads as a precise pocket.
   *
   * Rendered as flat, borderless, translucent `ScatterplotLayer` discs — a
   * mancala-bead treatment rather than the glossy glass-orb sprite this used
   * to be. deck.gl's default alpha-over blending means overlapping discs at
   * low zoom visibly deepen in opacity/saturation where pockets stack, so
   * density reads from layering alone without a separate color channel.
   */
  static nodes(pockets: PocketType[], palette: PaletteArtifactType['rgba'] | null): Layer {
    const pal = palette ?? {};
    const colors = accessibleTierColors(palette);
    const props: ScatterplotLayerProps<PocketType> = {
      'data': pockets,
      'filled': true,
      'getFillColor': (d: PocketType) => { const result = withAlpha(d.geoType === 'inferred' ? colors[d.tier] : colors[d.tier] ?? nodeFill(d, pal), NODE_FILL_ALPHA);
        return result; },
      'getPosition': (d: PocketType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: PocketType) => { return Math.sqrt(Math.max(1, d.count)) * NODE_RADIUS_METERS_PER_SQRT; },
      'id': 'pocket-nodes',
      'pickable': true,
      'radiusMaxPixels': NODE_MAX_PIXELS,
      'radiusMinPixels': NODE_MIN_PIXELS,
      'radiusUnits': 'meters',
      'stroked': false
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Campaign-association arcs (F-map-lod-2) — connects pockets that share
   * real campaign click traffic (`Protocol.ArcAssociationType`, computed
   * worker-side from the cross-upload spend/click accumulator), NOT nearest-
   * neighbor spatial proximity. `weight` (already normalized to the batch's
   * max in `LeadoMap`) modulates alpha and width so a strongly shared
   * campaign reads as a bolder connection than a weakly shared one. Renders
   * empty when there are no associations in the data — never falls back to a
   * fabricated proximity link.
   */
  static arcs(
    associations: Protocol.ArcAssociationType[],
    pocketLookup: ReadonlyMap<string, PocketType>,
    palette: PaletteArtifactType['rgba'] | null
  ): Layer {
    const maxWeight = associations.reduce((m, a) => { const result = Math.max(m, a.weight);
      return result; }, 0);
    const data: ArcDatumType[] = [];
    for (const assoc of associations) {
      const a = pocketLookup.get(assoc.aPocketId);
      const b = pocketLookup.get(assoc.bPocketId);
      if (a === undefined || b === undefined) { continue; }
      data.push({
        'sourcePosition': [a.lng, a.lat],
        'targetPosition': [b.lng, b.lat],
        'weight': maxWeight > 0 ? assoc.weight / maxWeight : 0
      });
    }
    const baseColor = MapPaletteRoles.foregroundMuted(palette);
    const [r, g, b] = rgbOf(baseColor);
    const arcColor = (d: ArcDatumType): Color => {
      const alpha = ARC_ALPHA_MIN + d.weight * (ARC_ALPHA_MAX - ARC_ALPHA_MIN);
      return [r, g, b, alpha];
    };
    const props: ArcLayerProps<ArcDatumType> = {
      'data': data,
      'getHeight': ARC_HEIGHT,
      'getSourceColor': arcColor,
      'getSourcePosition': (d: ArcDatumType) => { const result = d.sourcePosition; return result; },
      'getTargetColor': arcColor,
      'getTargetPosition': (d: ArcDatumType) => { const result = d.targetPosition; return result; },
      'getWidth': (d: ArcDatumType) => { return ARC_WIDTH_MIN + d.weight * (ARC_WIDTH_MAX - ARC_WIDTH_MIN); },
      'id': 'pocket-arcs',
      'pickable': false
    };
    return new ArcLayer(props);
  }

  /**
   * Selection halo around the selected pocket — an unfilled, stroked-only
   * `ScatterplotLayer` ring drawn at the node's own radius. Only the
   * selected pocket gets a border (this layer's data is filtered to one
   * point), so it doesn't reintroduce a border-on-every-marker look.
   */
  static highlight(pockets: PocketType[], selectedPocketId: string, palette: PaletteArtifactType['rgba'] | null): Layer {
    const selected = pockets.filter((p) => { return p.pocketId === selectedPocketId; });
    const ringColor = palette?.['ring'] ?? HIGHLIGHT_COLOR;
    const props: ScatterplotLayerProps<PocketType> = {
      'data': selected,
      'filled': false,
      'getLineColor': ringColor,
      'getLineWidth': HIGHLIGHT_LINE_WIDTH_PIXELS,
      'getPosition': (d: PocketType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: PocketType) => { return Math.sqrt(Math.max(1, d.count)) * NODE_RADIUS_METERS_PER_SQRT; },
      'id': 'pocket-highlight',
      'lineWidthMinPixels': HIGHLIGHT_LINE_WIDTH_PIXELS,
      'lineWidthUnits': 'pixels',
      'pickable': false,
      'radiusMaxPixels': NODE_MAX_PIXELS + HIGHLIGHT_RADIUS_PAD_PIXELS,
      'radiusMinPixels': HIGHLIGHT_MIN_PIXELS,
      'radiusUnits': 'meters',
      'stroked': true
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Severity pulse ring (gated pulse animation) — a stroked-only, unfilled
   * ring drawn over pockets carrying a genuinely notable (critical/high
   * severity) anomaly, per `PulseGate`. `radiusScale` is the sine-wave
   * multiplier sampled from the pulse clock; `updateTriggers` forces deck.gl
   * to re-evaluate the layer every tick even though `pockets` itself hasn't
   * changed. Colored by each pocket's own tier so the ring reads as "this
   * tier's marker, right now" rather than introducing a new hue.
   */
  static severityPulse(
    pockets: PocketType[],
    radiusScale: number,
    palette: PaletteArtifactType['rgba'] | null
  ): Layer {
    const props: ScatterplotLayerProps<PocketType> = {
      'data': pockets,
      'filled': false,
      'getLineColor': (d: PocketType) => { const result = tierColor(d.tier, palette); return result; },
      'getLineWidth': HIGHLIGHT_LINE_WIDTH_PIXELS,
      'getPosition': (d: PocketType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: PocketType) => { return Math.sqrt(Math.max(1, d.count)) * NODE_RADIUS_METERS_PER_SQRT; },
      'id': 'severity-pulse',
      'lineWidthMinPixels': HIGHLIGHT_LINE_WIDTH_PIXELS,
      'lineWidthUnits': 'pixels',
      'pickable': false,
      'radiusMaxPixels': NODE_MAX_PIXELS + HIGHLIGHT_RADIUS_PAD_PIXELS,
      'radiusMinPixels': HIGHLIGHT_MIN_PIXELS,
      'radiusScale': radiusScale,
      'radiusUnits': 'meters',
      'stroked': true,
      'updateTriggers': { 'radiusScale': radiusScale }
    };
    return new ScatterplotLayer(props);
  }

  /** Pre-shapes `Protocol.TimelineBucketType[]` into burst-fade layer data once — callers memoize this on `[timeline]` so it isn't re-flattened on every animation frame's `animTimeMs` tick. */
  static timelineCentroidsData(buckets: Protocol.TimelineBucketType[]): TimelineCentroidDatumType[] {
    const data: TimelineCentroidDatumType[] = [];
    for (const bucket of buckets) {
      for (const centroid of bucket.centroids) {
        data.push({ 'centroid': centroid, 'tMs': bucket.tMs });
      }
    }
    return data;
  }

  /**
   * Timeline centroid burst-fade layer. Each centroid appears bright when
   * animTimeMs ≈ its bucket's tMs and fades as the cursor moves past.
   * Driven by the local rAF animation time (not the throttled FSM cursor)
   * for smooth per-frame fading.
   */
  static timelineCentroids(
    data: TimelineCentroidDatumType[],
    animTimeMs: number,
    range: { 'maxMs': number; 'minMs': number },
    palette: PaletteArtifactType['rgba'] | null
  ): Layer {
    const halfLifeMs = (range.maxMs - range.minMs) / 12;
    const props: ScatterplotLayerProps<TimelineCentroidDatumType> = {
      'data': data,
      'getFillColor': (d: TimelineCentroidDatumType) => {
        const base = tierColor(d.centroid.tier, palette);
        const opacity = TimelineHelpers.burstOpacity(animTimeMs - d.tMs, halfLifeMs);
        return [base[0], base[1], base[2], opacity];
      },
      'getPosition': (d: TimelineCentroidDatumType) => { return [d.centroid.lng, d.centroid.lat, 0]; },
      'getRadius': (d: TimelineCentroidDatumType) => {
        return Math.sqrt(Math.max(1, d.centroid.magnitude)) * NODE_RADIUS_METERS_PER_SQRT;
      },
      'id': 'timeline-centroids',
      'pickable': false,
      'radiusMaxPixels': NODE_MAX_PIXELS,
      'radiusMinPixels': NODE_MIN_PIXELS,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Drilldown scope overlay — points from the most recent drilldown rendered
   * in cyan above the normal pocket nodes. Visible only when drilldownMapScope
   * is non-null (i.e. a drilldown:map result has arrived).
   */
  static drilldownScopeLayer(points: Protocol.MapPointType[], palette: PaletteArtifactType['rgba'] | null): Layer {
    const props: ScatterplotLayerProps<Protocol.MapPointType> = {
      'data': points,
      'getFillColor': MapPaletteRoles.drilldownScope(palette),
      'getPosition': (d: Protocol.MapPointType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: Protocol.MapPointType) => {
        return Math.sqrt(Math.max(1, d.magnitude ?? 1)) * NODE_RADIUS_METERS_PER_SQRT;
      },
      'id': 'drilldown-scope',
      'pickable': false,
      'radiusMaxPixels': NODE_MAX_PIXELS,
      'radiusMinPixels': NODE_MIN_PIXELS,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }

  /** Pocket id + centroid under a click, or null (guards non-pocket picks — the drilldown scope/heatmap/record layers are non-pickable, but this stays defensive). */
  static pickedPocket(info: PickingInfo): { 'lat': number; 'lng': number; 'pocketId': string } | null {
    const object: unknown = info.object;
    if (object === null || typeof object !== 'object' || !('pocketId' in object) || !('lat' in object) || !('lng' in object)) {
      return null;
    }
    const { lat, lng, pocketId } = object;
    if (typeof pocketId !== 'string' || typeof lat !== 'number' || typeof lng !== 'number') { return null; }
    return { 'lat': lat, 'lng': lng, 'pocketId': pocketId };
  }

  /** Pocket id under a click, or null. */
  static pickedPocketId(info: PickingInfo): string | null {
    return LeadoLayerFactory.pickedPocket(info)?.pocketId ?? null;
  }

  /** Alpha-2 country code under a click on the `country-selection` layer, or null (guards non-country picks — `info.object` for a `GeoJsonLayer` polygon pick is the source GeoJSON Feature itself). */
  static pickedCountryCode(info: PickingInfo): string | null {
    const object: unknown = info.object;
    if (object === null || typeof object !== 'object' || !('type' in object) || object.type !== 'Feature') {
      return null;
    }
    return CountryGeoIndex.alpha2Of(object as Feature<Geometry>);
  }

  /**
   * Record-level LOD tier (F-map-lod-1) — individual record points, rendered
   * in place of pocket-aggregate nodes once `RecordLodGate` enters its zoom
   * band in `LeadoMap.tsx`.
   * Smaller radius than pocket nodes so the two tiers are visually distinct;
   * colored by the owning pocket's tier (a record has no tier of its own).
   * Non-pickable — clicking a record is a no-op, not a full record inspector.
   */
  static recordPoints(points: Protocol.RecordPointType[], palette: PaletteArtifactType['rgba'] | null): Layer {
    const pal = palette ?? {};
    const props: ScatterplotLayerProps<Protocol.RecordPointType> = {
      'data': points,
      'getFillColor': (d: Protocol.RecordPointType) => { const result = tierColor(d.tier, pal); return result; },
      'getPosition': (d: Protocol.RecordPointType) => { return [d.lng, d.lat, 0]; },
      'getRadius': RECORD_POINT_RADIUS_METERS,
      'id': 'record-points',
      'pickable': false,
      'radiusMaxPixels': RECORD_POINT_MAX_PIXELS,
      'radiusMinPixels': RECORD_POINT_MIN_PIXELS,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Windowed pocket density (F-map date-range slider) — count+centroid-only
   * cells for an arbitrary absolute-date window, rendered when no per-record
   * tier/quality scoring exists for the sub-window (see WindowedPocketDensityType's
   * doc). A single neutral color, not tier-banded — this deliberately looks
   * different from the tier-scored orb layer so it never reads as real scoring.
   */
  static densityNodes(densities: Protocol.WindowedPocketDensityType[], palette: PaletteArtifactType['rgba'] | null): Layer {
    const props: ScatterplotLayerProps<Protocol.WindowedPocketDensityType> = {
      'data': densities,
      'getFillColor': (): Color => { const result = MapPaletteRoles.density(palette); return result; },
      'getPosition': (d: Protocol.WindowedPocketDensityType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: Protocol.WindowedPocketDensityType) => { const result = Math.log1p(d.count) * DENSITY_RADIUS_METERS_PER_LOG;
        return result; },
      'id': 'windowed-pocket-density',
      'pickable': false,
      'radiusMaxPixels': DENSITY_MAX_PIXELS,
      'radiusMinPixels': DENSITY_MIN_PIXELS,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Geohash-precision LOD aggregation cells — flat, non-interactive,
   * count-labeled circular badges (flomap.net's "Submission Cells" layer
   * treatment: flat solid color, bold count number, no gradient, no
   * interactivity). `level` selects the geohash precision tier ('coarse' or
   * 'fine') and drives both the fill color role and the radius/label
   * sizing, since coarse cells cover a geographically much larger area than
   * fine cells. A single neutral-per-level color, not tier-banded — this
   * deliberately looks different from the tier-scored orb layer so it never
   * reads as real scoring, the same convention densityNodes() follows.
   */
  static geohashLodCellLayers(
    cells: Protocol.GeohashLodCellType[],
    level: GeohashLodLevelType,
    palette: PaletteArtifactType['rgba'] | null
  ): GeohashLodLayerPairType {
    const fillColor = level === 'coarse' ? MapPaletteRoles.geohashCoarse(palette) : MapPaletteRoles.geohashFine(palette);
    const radiusMetersPerLog = level === 'coarse' ? GEOHASH_LOD_COARSE_RADIUS_METERS_PER_LOG : GEOHASH_LOD_FINE_RADIUS_METERS_PER_LOG;
    const radiusMinPixels = level === 'coarse' ? GEOHASH_LOD_COARSE_MIN_PIXELS : GEOHASH_LOD_FINE_MIN_PIXELS;
    const radiusMaxPixels = level === 'coarse' ? GEOHASH_LOD_COARSE_MAX_PIXELS : GEOHASH_LOD_FINE_MAX_PIXELS;
    const scatterProps: ScatterplotLayerProps<Protocol.GeohashLodCellType> = {
      'data': cells,
      'getFillColor': (): Color => { const result = fillColor; return result; },
      'getPosition': (d: Protocol.GeohashLodCellType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: Protocol.GeohashLodCellType) => { const result = Math.log1p(d.count) * radiusMetersPerLog; return result; },
      'id': GeohashLodLayerOrder.layerId({ 'level': level, 'role': 'fill' }),
      'pickable': false,
      'radiusMaxPixels': radiusMaxPixels,
      'radiusMinPixels': radiusMinPixels,
      'radiusUnits': 'meters',
      'stroked': false
    };
    const textProps: TextLayerProps<Protocol.GeohashLodCellType> = {
      'data': cells,
      'getColor': (): Color => { const result = MapPaletteRoles.geohashLabel(palette); return result; },
      'getPosition': (d: Protocol.GeohashLodCellType) => { return [d.lng, d.lat, 0]; },
      'getSize': GEOHASH_LOD_LABEL_SIZE_PX,
      'getText': (d: Protocol.GeohashLodCellType) => { const result = String(d.count); return result; },
      'id': GeohashLodLayerOrder.layerId({ 'level': level, 'role': 'label' }),
      'pickable': false
    };
    return {
      'fill': new ScatterplotLayer(scatterProps),
      'label': new TextLayer(textProps)
    };
  }

  static geohashLodOverlayLayers(
    coarseCells: Protocol.GeohashLodCellType[],
    fineCells: Protocol.GeohashLodCellType[],
    palette: PaletteArtifactType['rgba'] | null
  ): Layer[] {
    const coarse = coarseCells.length > 0 ? LeadoLayerFactory.geohashLodCellLayers(coarseCells, 'coarse', palette) : null;
    const fine = fineCells.length > 0 ? LeadoLayerFactory.geohashLodCellLayers(fineCells, 'fine', palette) : null;
    const layers: Layer[] = [];
    for (const entry of GeohashLodLayerOrder.resolve(coarseCells.length, fineCells.length)) {
      const pair = entry.level === 'coarse' ? coarse : fine;
      if (pair !== null) {
        layers.push(pair[entry.role]);
      }
    }
    return layers;
  }
}
