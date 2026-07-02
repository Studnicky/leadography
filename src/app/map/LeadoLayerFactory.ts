import type { Color, Layer, PickingInfo } from '@deck.gl/core';
import type { ArcLayerProps, ScatterplotLayerProps } from '@deck.gl/layers';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';

import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { TripsLayer } from '@deck.gl/geo-layers';
import { ArcLayer, GeoJsonLayer, ScatterplotLayer, SolidPolygonLayer } from '@deck.gl/layers';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';

import { GeoFilter } from './GeoFilter.js';
import { MapPaletteRoles } from './MapPaletteRoles.js';
import { TimelineHelpers } from './TimelineHelpers.js';

// ── Layer data shapes (module-private) ────────────────────────────────────────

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

type TimelineCentroidDatumType = {
  'centroid': Protocol.TimelineCentroidType;
  'tMs': number;
};

// ── Constants ─────────────────────────────────────────────────────────────────

// Level-of-detail sizing. radiusUnits 'meters' means the node scales with zoom;
// the min/max pixel clamp keeps it visible when zoomed far out and capped when
// zoomed in — the inverse-proportionate LOD the map needs at every zoom.
const NODE_MIN_PIXELS = 3;
const NODE_MAX_PIXELS = 42;
const NODE_RADIUS_METERS_PER_SQRT = 9000;

const HIGHLIGHT_MIN_PIXELS = 10;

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

/** Tier base color from palette with FALLBACK_TIER fallback. */
function tierColor(tier: Protocol.LeadTierType, palette: PaletteArtifactType['rgba'] | null): Color {
  if (palette === null) { return FALLBACK_TIER[tier]; }
  const key = `tier-${tier}-base`;
  return palette[key] ?? FALLBACK_TIER[tier];
}

// Whole-earth quad → a dark sphere/ocean fill under the land on the globe, and a
// dark backdrop in 2D.
const OCEAN_POLYGON: [number, number][] = [
  [-180, -89.9], [180, -89.9], [180, 89.9], [-180, 89.9]
];

/** Extract the R, G, B components from a Color, defaulting to 0 if undefined. */
function rgbOf(c: Color): readonly [number, number, number] {
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
}

// ── LeadoLayerFactory ─────────────────────────────────────────────────────────

export class LeadoLayerFactory {
  /**
   * The layers whose construction cost does NOT depend on per-frame playback
   * time (F-PERF-2) — basemap, heatmap, arcs, nodes, highlight, drilldown
   * scope. Callers memoize this on `[pockets, palette, selectedPocketId,
   * drilldownMapScope, associations, pocketLookup]`, so `GeoFilter.partition`'s
   * full traversal and the heatmap's two `.filter()` passes run once per
   * genuine data/selection change, not once per animation frame.
   */
  static buildStatic(args: {
    /** Pocket-pair campaign-association arcs (F-map-lod-2) — see `arcs()`. */
    'associations': Protocol.ArcAssociationType[];
    'countryMesh': Feature<MultiLineString> | null;
    'countryPolygons': FeatureCollection<Geometry> | null;
    'drilldownMapScope': { 'points': Protocol.MapPointType[] } | null;
    'palette': PaletteArtifactType['rgba'] | null;
    /**
     * pocketId → pocket lookup for arc endpoint resolution. Real (non-synthetic)
     * pockets only, already narrowed by the caller's tier/daypart filters —
     * distinct from `pockets` below, which may be LOD-grouped into synthetic
     * `grp:` aggregates that carry no resolvable real pocketId.
     */
    'pocketLookup': ReadonlyMap<string, PocketType>;
    'pockets': PocketType[];
    'renderBasemap': boolean;
    'selectedPocketId': string | null;
  }): Layer[] {
    const pal = args.palette ?? null;
    const layers: Layer[] = args.renderBasemap
      ? LeadoLayerFactory.basemap(args.countryMesh, args.countryPolygons, pal)
      : [];
    const mapped = GeoFilter.partition(args.pockets).plottable;
    layers.push(...LeadoLayerFactory.heatmap(mapped, pal));
    layers.push(LeadoLayerFactory.arcs(args.associations, args.pocketLookup, pal));
    layers.push(LeadoLayerFactory.nodes(mapped, pal));
    if (args.selectedPocketId !== null) {
      layers.push(LeadoLayerFactory.highlight(mapped, args.selectedPocketId));
    }
    if (args.drilldownMapScope !== null) {
      layers.push(LeadoLayerFactory.drilldownScopeLayer(args.drilldownMapScope.points, pal));
    }
    return layers;
  }

  /**
   * The layers that genuinely need the per-frame playback clock (F-PERF-2) —
   * the trips animation and the timeline centroid burst-fade. Cheap thin
   * layer-prop construction only; callers recompute this every frame without
   * memoizing it, since it must reflect `currentTime`/`animTimeMs` anyway.
   */
  static buildDynamic(args: {
    'animTimeMs': number;
    'currentTime': number;
    'palette': PaletteArtifactType['rgba'] | null;
    'timeline': { 'buckets': Protocol.TimelineBucketType[]; 'range': { 'maxMs': number; 'minMs': number } } | null;
    'trips': Protocol.TripPathType[];
    'tripsVisible': boolean;
  }): Layer[] {
    const pal = args.palette ?? null;
    const layers: Layer[] = [];
    if (args.timeline !== null) {
      layers.push(LeadoLayerFactory.timelineCentroids(args.timeline.buckets, args.animTimeMs, args.timeline.range, pal));
    }
    if (args.tripsVisible && args.trips.length > 0) {
      layers.push(LeadoLayerFactory.trips(args.trips, args.currentTime, pal));
    }
    return layers;
  }

  static trips(trips: Protocol.TripPathType[], currentTime: number, palette: PaletteArtifactType['rgba'] | null): Layer {
    const data: TripDatumType[] = trips.map((t) => {
      return {
        'path': [[t.fromLng, t.fromLat], [t.toLng, t.toLat]] as [number, number][],
        'timestamps': [t.startMs, t.endMs]
      };
    });
    return new TripsLayer<TripDatumType>({
      'currentTime': currentTime,
      'data': data,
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
   * Ocean sphere + filled land + country outlines — the `_GlobeView` (3D)
   * backdrop. The 2D map gets its basemap from real vector tiles
   * (`MapLibreCanvas.tsx`) instead; this deck-rendered fallback is for the
   * globe view only, which has no MapLibre equivalent (MapLibre's globe
   * projection is not yet combined with the deck overlay in this stack —
   * see LeadoMap.tsx).
   *
   * Land renders as two layers: a filled `GeoJsonLayer` over
   * `countryPolygons` (already excludes the antimeridian-unsafe geometries —
   * see `WorldCountries`'s doc — so it never triangulates an unsplit ring
   * into a band spanning the map width) gives every safe country a distinct
   * land color, and an unfilled `GeoJsonLayer` over the `countryMesh` outline
   * (a `MultiLineString` of shared borders, drawn for every country
   * including the excluded ones — a stroked line has no interior to
   * triangulate) gives crisp borders everywhere.
   */
  static basemap(
    countryMesh: Feature<MultiLineString> | null,
    countryPolygons: FeatureCollection<Geometry> | null,
    palette: PaletteArtifactType['rgba'] | null
  ): Layer[] {
    const oceanColor = MapPaletteRoles.ocean(palette);
    const landColor = MapPaletteRoles.land(palette);
    const landLineColor = MapPaletteRoles.landLine(palette);
    const layers: Layer[] = [
      new SolidPolygonLayer<{ 'polygon': [number, number][] }>({
        'data': [{ 'polygon': OCEAN_POLYGON }],
        'getFillColor': oceanColor,
        'getPolygon': (d) => { const result = d.polygon; return result; },
        'id': 'basemap-ocean',
        'pickable': false
      })
    ];
    if (countryPolygons !== null) {
      layers.push(new GeoJsonLayer<Feature<Geometry>>({
        'data': countryPolygons,
        'filled': true,
        'getFillColor': landColor,
        'id': 'basemap-land-fill',
        'pickable': false,
        'stroked': false
      }));
    }
    if (countryMesh !== null) {
      layers.push(new GeoJsonLayer<Feature<MultiLineString>>({
        'data': countryMesh,
        'filled': false,
        'getLineColor': landLineColor,
        'getLineWidth': 1,
        'id': 'basemap-land-line',
        'lineWidthMinPixels': 0.75,
        'pickable': false,
        'stroked': true
      }));
    }
    return layers;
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
    palette: PaletteArtifactType['rgba'] | null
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
    const layers: Layer[] = [];
    if (scalePockets.length > 0) {
      layers.push(new HeatmapLayer<PocketType>({
        'colorRange': [[...scale0, 0], [...scale1, 128], [...scale2, 210]],
        'data': scalePockets,
        'getPosition': (d: PocketType) => { return [d.lng, d.lat]; },
        'getWeight': (d: PocketType) => { const result = Math.log1p(d.count);
          return result; },
        'id': 'heat-scale',
        'radiusPixels': 40
      }));
    }
    if (poisonPockets.length > 0) {
      layers.push(new HeatmapLayer<PocketType>({
        'colorRange': [[...poison0, 0], [...poison1, 128], [...poison2, 210]],
        'data': poisonPockets,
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
   * geo is fainter and ring-outlined so it never reads as a precise pocket.
   */
  static nodes(pockets: PocketType[], palette: PaletteArtifactType['rgba'] | null): Layer {
    const pal = palette ?? {};
    const props: ScatterplotLayerProps<PocketType> = {
      'data': pockets,
      'getFillColor': (d: PocketType) => { const result = nodeFill(d, pal); return result; },
      'getLineColor': [255, 255, 255, 90],
      'getPosition': (d: PocketType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: PocketType) => { return Math.sqrt(Math.max(1, d.count)) * NODE_RADIUS_METERS_PER_SQRT; },
      'id': 'pocket-nodes',
      'lineWidthMinPixels': 1,
      'pickable': true,
      'radiusMaxPixels': NODE_MAX_PIXELS,
      'radiusMinPixels': NODE_MIN_PIXELS,
      'radiusUnits': 'meters',
      'stroked': true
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

  /** White ring around the selected pocket. */
  static highlight(pockets: PocketType[], selectedPocketId: string): Layer {
    const selected = pockets.filter((p) => { return p.pocketId === selectedPocketId; });
    const props: ScatterplotLayerProps<PocketType> = {
      'data': selected,
      'filled': false,
      'getLineColor': [255, 255, 255, 230],
      'getPosition': (d: PocketType) => { return [d.lng, d.lat, 0]; },
      'getRadius': (d: PocketType) => { return Math.sqrt(Math.max(1, d.count)) * NODE_RADIUS_METERS_PER_SQRT; },
      'id': 'pocket-highlight',
      'lineWidthMinPixels': 2,
      'pickable': false,
      'radiusMaxPixels': NODE_MAX_PIXELS + 6,
      'radiusMinPixels': HIGHLIGHT_MIN_PIXELS,
      'radiusUnits': 'meters',
      'stroked': true
    };
    return new ScatterplotLayer(props);
  }

  /**
   * Timeline centroid burst-fade layer. Each centroid appears bright when
   * animTimeMs ≈ its bucket's tMs and fades as the cursor moves past.
   * Driven by the local rAF animation time (not the throttled FSM cursor)
   * for smooth per-frame fading.
   */
  static timelineCentroids(
    buckets: Protocol.TimelineBucketType[],
    animTimeMs: number,
    range: { 'maxMs': number; 'minMs': number },
    palette: PaletteArtifactType['rgba'] | null
  ): Layer {
    const halfLifeMs = (range.maxMs - range.minMs) / 12;
    const data: TimelineCentroidDatumType[] = [];
    for (const bucket of buckets) {
      for (const centroid of bucket.centroids) {
        data.push({ 'centroid': centroid, 'tMs': bucket.tMs });
      }
    }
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

  /** Pocket id under a click, or null. */
  static pickedPocketId(info: PickingInfo): string | null {
    const object: unknown = info.object;
    if (object !== null && typeof object === 'object' && 'pocketId' in object) {
      const id = (object).pocketId;
      return typeof id === 'string' ? id : null;
    }
    return null;
  }

  /**
   * Record-level LOD tier (F-map-lod-1) — individual record points, rendered
   * in place of pocket-aggregate nodes once the map zooms past the
   * record-LOD threshold (`RECORD_LOD_ZOOM_THRESHOLD` in `LeadoMap.tsx`).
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
}
