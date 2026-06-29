import type { Color, Layer, PickingInfo } from '@deck.gl/core';
import type { ArcLayerProps, ScatterplotLayerProps } from '@deck.gl/layers';
import type { Feature, FeatureCollection, Geometry } from 'geojson';

import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { TripsLayer } from '@deck.gl/geo-layers';
import { ArcLayer, GeoJsonLayer, ScatterplotLayer, SolidPolygonLayer } from '@deck.gl/layers';

import type { Protocol } from '../worker/protocol.js';
import type { PaletteArtifact } from '../theme/paletteTypes.js';

import { GeoFilter } from './GeoFilter.js';
import { TimelineHelpers } from './TimelineHelpers.js';

// ── Layer data shapes (module-private) ────────────────────────────────────────

type TripDatumType = {
  'path': [number, number][];
  'timestamps': number[];
};

type ArcDatumType = {
  'sourcePosition': [number, number];
  'targetPosition': [number, number];
  'tier': Protocol.LeadTierType;
};

type PocketType = Protocol.GeoSegmentMetricsType;

type TimelineCentroidDatumType = {
  'centroid': Protocol.TimelineCentroidType;
  'tMs': number;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const ARC_CANDIDATE_LIMIT = 30;
// Squared degrees (~5° radius). Arcs only between nearby pockets — genuine spatial
// cohesion, never fabricated cross-continental links.
const ARC_MAX_DIST_SQ = 25;

// Level-of-detail sizing. radiusUnits 'meters' means the node scales with zoom;
// the min/max pixel clamp keeps it visible when zoomed far out and capped when
// zoomed in — the inverse-proportionate LOD the map needs at every zoom.
const NODE_MIN_PIXELS = 3;
const NODE_MAX_PIXELS = 42;
const NODE_RADIUS_METERS_PER_SQRT = 9000;

const HIGHLIGHT_MIN_PIXELS = 10;

// Fallback constants used when palette is null or missing a key.
const FALLBACK_TIER: Record<Protocol.LeadTierType, Color> = {
  'poison': [220, 50, 50, 235],
  'scale': [0, 200, 120, 235],
  'uncertain': [255, 150, 40, 235],
  'watchlist': [255, 205, 60, 235]
};
const FALLBACK_OCEAN: Color = [6, 12, 22, 255];
const FALLBACK_LAND: Color = [17, 26, 41, 255];
const FALLBACK_LAND_LINE: Color = [42, 58, 84, 160];
const FALLBACK_HEAT_SCALE: Color[] = [
  [0, 200, 120, 0], [0, 200, 120, 140], [0, 220, 140, 230]
];
const FALLBACK_HEAT_POISON: Color[] = [
  [220, 50, 50, 0], [220, 50, 50, 140], [240, 70, 70, 230]
];

/** Tier base or faint color from palette with FALLBACK_TIER fallback. */
function nodeFill(pocket: PocketType, palette: PaletteArtifact['rgba']): Color {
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
function tierColor(tier: Protocol.LeadTierType, palette: PaletteArtifact['rgba'] | null): Color {
  if (palette === null) { return FALLBACK_TIER[tier]; }
  const key = `tier-${tier}-base`;
  return palette[key] ?? FALLBACK_TIER[tier];
}

/** Extract RGB from palette at key, override alpha. Returns a 4-tuple Color. */
function heatColor(rgba: Record<string, [number, number, number, number]>, key: string, alpha: number): Color {
  const c = rgba[key];
  if (c === undefined) { return [0, 0, 0, alpha]; }
  return [c[0], c[1], c[2], alpha];
}

// Whole-earth quad → a dark sphere/ocean fill under the land on the globe, and a
// dark backdrop in 2D.
const OCEAN_POLYGON: [number, number][] = [
  [-180, -89.9], [180, -89.9], [180, 89.9], [-180, 89.9]
];

const HEAT_RADIUS_PX = 40;

// ── LeadoLayerFactory ─────────────────────────────────────────────────────────

export class LeadoLayerFactory {
  static build(args: {
    'animTimeMs': number;
    'countries': FeatureCollection<Geometry> | null;
    'currentTime': number;
    'drilldownMapScope': { 'points': Protocol.MapPointType[] } | null;
    'palette': PaletteArtifact['rgba'] | null;
    'pockets': PocketType[];
    'selectedPocketId': string | null;
    'timeline': { 'buckets': Protocol.TimelineBucketType[]; 'range': { 'maxMs': number; 'minMs': number } } | null;
    'trips': Protocol.TripPathType[];
    'tripsVisible': boolean;
  }): Layer[] {
    const pal = args.palette ?? null;
    const layers: Layer[] = LeadoLayerFactory.basemap(args.countries, pal);
    // Exclude unresolvable-geo pockets from all map layers. They remain in
    // application state for drilldown/lists/insights.
    const mapped = GeoFilter.partition(args.pockets).plottable;
    // Heat layers render beneath arc + node overlays so points remain readable.
    layers.push(...LeadoLayerFactory.heatmap(mapped, pal));
    layers.push(LeadoLayerFactory.arcs(mapped, pal));
    layers.push(LeadoLayerFactory.nodes(mapped, pal));
    if (args.selectedPocketId !== null) {
      layers.push(LeadoLayerFactory.highlight(mapped, args.selectedPocketId));
    }
    if (args.timeline !== null) {
      layers.push(LeadoLayerFactory.timelineCentroids(args.timeline.buckets, args.animTimeMs, args.timeline.range, pal));
    }
    if (args.drilldownMapScope !== null) {
      layers.push(LeadoLayerFactory.drilldownScopeLayer(args.drilldownMapScope.points, pal));
    }
    if (args.tripsVisible && args.trips.length > 0) {
      layers.push(LeadoLayerFactory.trips(args.trips, args.currentTime, pal));
    }
    return layers;
  }

  static trips(trips: Protocol.TripPathType[], currentTime: number, palette: PaletteArtifact['rgba'] | null): Layer {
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
      'getColor': palette?.['map-trips'] ?? [0, 200, 255, 200],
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

  /** Dark ocean sphere + country landmasses — the worldmonitor-style backdrop. */
  static basemap(countries: FeatureCollection<Geometry> | null, palette: PaletteArtifact['rgba'] | null): Layer[] {
    const oceanColor: Color = palette?.['map-ocean'] ?? FALLBACK_OCEAN;
    const landColor: Color = palette?.['map-land'] ?? FALLBACK_LAND;
    const landLineColor: Color = palette?.['map-land-line'] ?? FALLBACK_LAND_LINE;
    const ocean = new SolidPolygonLayer<{ 'polygon': [number, number][] }>({
      'data': [{ 'polygon': OCEAN_POLYGON }],
      'getFillColor': oceanColor,
      'getPolygon': (d) => { const result = d.polygon; return result; },
      'id': 'basemap-ocean',
      'pickable': false
    });
    if (countries === null) {
      return [ocean];
    }
    const land = new GeoJsonLayer<Feature<Geometry>>({
      'data': countries,
      'getFillColor': landColor,
      'getLineColor': landLineColor,
      'getLineWidth': 1,
      'id': 'basemap-land',
      'lineWidthMinPixels': 0.5,
      'pickable': false,
      'stroked': true
    });
    return [ocean, land];
  }

  /**
   * Scale-vs-poison density heatmaps. Two kernel-density layers — one per
   * extreme tier — weighted by pocket score. Renders beneath nodes so point
   * picking is unaffected. Pockets of other tiers (uncertain/watchlist) are
   * intentionally excluded: the heat map is a density signal for the two
   * decisive tiers only.
   */
  static heatmap(pockets: PocketType[], palette: PaletteArtifact['rgba'] | null): Layer[] {
    const heatScaleColors: Color[] = palette !== null ? [
      heatColor(palette, 'heat-scale-0', 0),
      heatColor(palette, 'heat-scale-1', 140),
      heatColor(palette, 'heat-scale-2', 230)
    ] : FALLBACK_HEAT_SCALE;
    const heatPoisonColors: Color[] = palette !== null ? [
      heatColor(palette, 'heat-poison-0', 0),
      heatColor(palette, 'heat-poison-1', 140),
      heatColor(palette, 'heat-poison-2', 230)
    ] : FALLBACK_HEAT_POISON;
    const scale = pockets.filter((p) => { return p.tier === 'scale'; });
    const poison = pockets.filter((p) => { return p.tier === 'poison'; });

    return [
      new HeatmapLayer<PocketType>({
        'colorRange': heatScaleColors,
        'data': scale,
        'getPosition': (d) => { return [d.lng, d.lat]; },
        'getWeight': (d) => { const result = d.score;
          return result; },
        'id': 'heat-scale',
        'pickable': false,
        'radiusPixels': HEAT_RADIUS_PX
      }),
      new HeatmapLayer<PocketType>({
        'colorRange': heatPoisonColors,
        'data': poison,
        'getPosition': (d) => { return [d.lng, d.lat]; },
        'getWeight': (d) => { const result = d.score;
          return result; },
        'id': 'heat-poison',
        'pickable': false,
        'radiusPixels': HEAT_RADIUS_PX
      })
    ];
  }

  /**
   * Pocket nodes with pixel-clamped LOD. radiusUnits 'meters' + min/max pixels:
   * always visible when zoomed out, scaling up as the user zooms in. Inferred
   * geo is fainter and ring-outlined so it never reads as a precise pocket.
   */
  static nodes(pockets: PocketType[], palette: PaletteArtifact['rgba'] | null): Layer {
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

  static arcs(pockets: PocketType[], palette: PaletteArtifact['rgba'] | null): Layer {
    const data = LeadoLayerFactory.arcData(pockets);
    const props: ArcLayerProps<ArcDatumType> = {
      'data': data,
      'getSourceColor': (d: ArcDatumType) => { const c = tierColor(d.tier, palette); return [c[0], c[1], c[2], 70]; },
      'getSourcePosition': (d: ArcDatumType) => { const result = d.sourcePosition; return result; },
      'getTargetColor': (d: ArcDatumType) => { const c = tierColor(d.tier, palette); return [c[0], c[1], c[2], 70]; },
      'getTargetPosition': (d: ArcDatumType) => { const result = d.targetPosition; return result; },
      'getWidth': 1,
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
    palette: PaletteArtifact['rgba'] | null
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
  static drilldownScopeLayer(points: Protocol.MapPointType[], palette: PaletteArtifact['rgba'] | null): Layer {
    const props: ScatterplotLayerProps<Protocol.MapPointType> = {
      'data': points,
      'getFillColor': palette?.['map-drilldown-scope'] ?? [0, 220, 255, 200],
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

  private static arcData(pockets: PocketType[]): ArcDatumType[] {
    if (pockets.length < 2) {
      return [];
    }
    const sorted = [...pockets].sort((a, b) => { return b.score - a.score; });
    const top = sorted.slice(0, Math.min(ARC_CANDIDATE_LIMIT, sorted.length));
    const arcs: ArcDatumType[] = [];
    top.forEach((source) => {
      const nearest = LeadoLayerFactory.findNearest(source, pockets);
      if (nearest === null) {
        return;
      }
      const dx = nearest.lng - source.lng;
      const dy = nearest.lat - source.lat;
      if (dx * dx + dy * dy >= ARC_MAX_DIST_SQ) {
        return;
      }
      arcs.push({
        'sourcePosition': [source.lng, source.lat],
        'targetPosition': [nearest.lng, nearest.lat],
        'tier': source.tier
      });
    });
    return arcs;
  }

  private static findNearest(source: PocketType, pockets: PocketType[]): PocketType | null {
    let minDist = Infinity;
    let nearest: PocketType | null = null;
    pockets.forEach((candidate) => {
      if (candidate.pocketId === source.pocketId) {
        return;
      }
      const dx = candidate.lng - source.lng;
      const dy = candidate.lat - source.lat;
      const dist = dx * dx + dy * dy;
      if (dist < minDist) {
        minDist = dist;
        nearest = candidate;
      }
    });
    return nearest;
  }
}
