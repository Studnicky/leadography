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

const TIER_COLORS: Record<Protocol.LeadTierType, Color> = {
  'poison': [220, 50, 50, 200],
  'scale': [0, 200, 100, 200],
  'uncertain': [255, 140, 0, 200],
  'watchlist': [255, 200, 0, 200]
};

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

  static build(pockets: Protocol.GeoSegmentMetricsType[], is3D: boolean): Layer[] {
    return [
      LeadoLayerFactory.heatmap(pockets),
      LeadoLayerFactory.hex(pockets, is3D),
      LeadoLayerFactory.scatter(pockets),
      LeadoLayerFactory.arcs(pockets)
    ];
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

  static hex(pockets: Protocol.GeoSegmentMetricsType[], extruded: boolean): Layer {
    if (extruded) {
      return new H3HexagonLayer<HexDatumType>({
        'coverage': 0.9,
        'data': pockets,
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
      'data': pockets,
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
