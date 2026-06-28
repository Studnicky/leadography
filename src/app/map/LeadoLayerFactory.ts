import type { Color, Layer } from '@deck.gl/core';
import type { H3HexagonLayerProps } from '@deck.gl/geo-layers';
import type { ArcLayerProps, ScatterplotLayerProps } from '@deck.gl/layers';

import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { H3HexagonLayer } from '@deck.gl/geo-layers';
import { ArcLayer, ScatterplotLayer } from '@deck.gl/layers';

import type { Protocol } from '../worker/protocol.js';

// ── Layer data shapes (module-private) ────────────────────────────────────────

type ArcDatumType = {
  'sourcePosition': [number, number];
  'targetPosition': [number, number];
  'tier': Protocol.LeadTierType;
};

type HeatPointType = {
  'position': [number, number];
  'weight': number;
};

type HexDatumType = Protocol.GeoSegmentMetricsType;

type PointDatumType = Protocol.GeoSegmentMetricsType & { 'geoType': 'provided' };

// ── Constants ─────────────────────────────────────────────────────────────────

const ARC_CANDIDATE_LIMIT = 30;

// Squared degrees (~5° radius ≈ 500 km). Arcs are drawn only between nearby pockets
// to represent genuine spatial cohesion, not fabricated cross-continental links.
const ARC_MAX_DIST_SQ = 25;

const ELEVATION_SCALE = 50;

// Inferred-geo pockets are drawn flat and translucent so a country/region-centroid
// guess is never presented as a precise, confident pocket (MAP-2 / REQ-PROV P4).
const INFERRED_OPACITY = 0.28;
const INFERRED_ALPHA = 90;

const TIER_COLORS: Record<Protocol.LeadTierType, Color> = {
  'poison': [220, 50, 50, 200],
  'scale': [0, 200, 100, 200],
  'uncertain': [255, 140, 0, 200],
  'watchlist': [255, 200, 0, 200]
};

/** Same tier hue at reduced alpha — the visual signal for inferred (low-fidelity) geo. */
function translucentTier(tier: Protocol.LeadTierType): Color {
  const base = TIER_COLORS[tier];
  return [base[0], base[1], base[2], INFERRED_ALPHA];
}

// ── LeadoLayerFactory ─────────────────────────────────────────────────────────

export class LeadoLayerFactory {
  static arcs(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const data = LeadoLayerFactory.arcData(pockets);
    const props: ArcLayerProps<ArcDatumType> = {
      'data': data,
      'getSourceColor': (d: ArcDatumType) => { const result = TIER_COLORS[d.tier];
        return result; },
      'getSourcePosition': (d: ArcDatumType) => { const result = d.sourcePosition;
        return result; },
      'getTargetColor': (d: ArcDatumType) => { const result = TIER_COLORS[d.tier];
        return result; },
      'getTargetPosition': (d: ArcDatumType) => { const result = d.targetPosition;
        return result; },
      'getWidth': 1,
      'id': 'pocket-arcs',
      'opacity': 0.25,
      'pickable': false
    };
    return new ArcLayer(props);
  }

  static build(pockets: Protocol.GeoSegmentMetricsType[], is3D: boolean, selectedPocketId?: string | null): Layer[] {
    const layers: Layer[] = [
      LeadoLayerFactory.heatmap(pockets),
      LeadoLayerFactory.hex(pockets, is3D),
      LeadoLayerFactory.hexInferred(pockets),
      LeadoLayerFactory.scatter(pockets),
      LeadoLayerFactory.arcs(pockets)
    ];
    if (selectedPocketId !== null && selectedPocketId !== undefined) {
      layers.push(LeadoLayerFactory.highlight(pockets, selectedPocketId));
    }
    return layers;
  }

  static highlight(pockets: Protocol.GeoSegmentMetricsType[], selectedPocketId: string): Layer {
    const selected = pockets.filter((p) => { return p.pocketId === selectedPocketId; });
    return new H3HexagonLayer<HexDatumType>({
      'coverage': 0.92,
      'data': selected,
      'extruded': false,
      'getFillColor': [0, 0, 0, 0],
      'getHexagon': (d: HexDatumType) => { const result = d.h3Cell;
        return result; },
      'getLineColor': [255, 255, 255, 220],
      'id': 'pocket-highlight',
      'lineWidthMinPixels': 2,
      'opacity': 1,
      'pickable': false,
      'stroked': true
    });
  }

  static heatmap(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const data: HeatPointType[] = pockets.map((p) => {
      return { 'position': [p.lng, p.lat], 'weight': p.score };
    });
    return new HeatmapLayer({
      'colorRange': [
        [0, 0, 255, 180],
        [0, 200, 100, 180],
        [255, 140, 0, 180],
        [255, 200, 0, 180],
        [220, 50, 50, 200]
      ],
      'data': data,
      'getPosition': (d: HeatPointType) => { const result = d.position;
        return result; },
      'getWeight': (d: HeatPointType) => { const result = d.weight;
        return result; },
      'id': 'score-heatmap',
      'radiusPixels': 60
    });
  }

  /** Confident pockets (provided/derived geo) — solid, extruded in 3D. */
  static hex(pockets: Protocol.GeoSegmentMetricsType[], extruded: boolean): Layer {
    const confident = pockets.filter((p) => { return p.geoType !== 'inferred'; });
    if (extruded) {
      return new H3HexagonLayer<HexDatumType>({
        'coverage': 0.9,
        'data': confident,
        'elevationScale': ELEVATION_SCALE,
        'extruded': true,
        'getElevation': (d: HexDatumType) => { const result = d.count;
          return result; },
        'getFillColor': (d: HexDatumType) => { const result = TIER_COLORS[d.tier];
          return result; },
        'getHexagon': (d: HexDatumType) => { const result = d.h3Cell;
          return result; },
        'id': 'pocket-hex',
        'opacity': 0.7,
        'pickable': true
      });
    }
    const props: H3HexagonLayerProps<HexDatumType> = {
      'coverage': 0.9,
      'data': confident,
      'extruded': false,
      'getFillColor': (d: HexDatumType) => { const result = TIER_COLORS[d.tier];
        return result; },
      'getHexagon': (d: HexDatumType) => { const result = d.h3Cell;
        return result; },
      'id': 'pocket-hex',
      'opacity': 0.7,
      'pickable': true
    };
    return new H3HexagonLayer(props);
  }

  /**
   * Inferred-geo pockets — always flat (never extruded) and translucent, so a
   * country/region-centroid inference reads as approximate, not a precise pocket
   * (MAP-2). Rendered as its own layer beneath the confident hexes.
   */
  static hexInferred(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const inferred = pockets.filter((p) => { return p.geoType === 'inferred'; });
    const props: H3HexagonLayerProps<HexDatumType> = {
      'coverage': 0.98,
      'data': inferred,
      'extruded': false,
      'getFillColor': (d: HexDatumType) => { const result = translucentTier(d.tier);
        return result; },
      'getHexagon': (d: HexDatumType) => { const result = d.h3Cell;
        return result; },
      'id': 'pocket-hex-inferred',
      'opacity': INFERRED_OPACITY,
      'pickable': true,
      'stroked': true
    };
    return new H3HexagonLayer(props);
  }

  static scatter(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const provided = pockets.filter((p): p is PointDatumType => { return p.geoType === 'provided'; });
    const props: ScatterplotLayerProps<PointDatumType> = {
      'data': provided,
      'getFillColor': (d: PointDatumType) => { const result = TIER_COLORS[d.tier];
        return result; },
      'getPosition': (d: PointDatumType) => { return [d.lng, d.lat, 0]; },
      'getRadius': 500,
      'id': 'provided-points',
      'opacity': 0.8,
      'pickable': true,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }

  private static arcData(pockets: Protocol.GeoSegmentMetricsType[]): ArcDatumType[] {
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
      const distSq = dx * dx + dy * dy;
      if (distSq >= ARC_MAX_DIST_SQ) {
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

  private static findNearest(
    source: Protocol.GeoSegmentMetricsType,
    pockets: Protocol.GeoSegmentMetricsType[]
  ): Protocol.GeoSegmentMetricsType | null {
    let minDist = Infinity;
    let nearest: Protocol.GeoSegmentMetricsType | null = null;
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
