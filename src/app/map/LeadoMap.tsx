/**
 * LeadoMap — deck.gl (HeatmapLayer / H3HexagonLayer / ScatterplotLayer) over
 * maplibre-gl with a PMTiles / OpenFreeMap basemap.
 *
 * Architecture:
 *   - Map is created imperatively in useEffect; React owns only the container div.
 *   - MapboxOverlay (@deck.gl/mapbox) bridges deck.gl into maplibre's WebGL context.
 *   - Layers are rebuilt from aggregateStore on every delta; the overlay is updated
 *     via setProps (no remount).
 *   - PMTiles protocol is registered once at module load via addProtocol.
 *   - 2D/3D toggle: in 3D, H3HexagonLayer is extruded with elevation = pocket.count
 *     × elevationScale; the map tilts to 45° pitch. Tier colour applies in both modes.
 *   - No AGPL worldmonitor code — visual direction reproduced on open primitives.
 *
 * @module
 */

import type { Layer } from '@deck.gl/core';
import type { H3HexagonLayerProps } from '@deck.gl/geo-layers';
import type { ScatterplotLayerProps } from '@deck.gl/layers';
import type { AddProtocolAction } from 'maplibre-gl';

import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { H3HexagonLayer } from '@deck.gl/geo-layers';
import { ScatterplotLayer } from '@deck.gl/layers';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { DARK, layers } from '@protomaps/basemaps';
import maplibregl, { addProtocol } from 'maplibre-gl';
import * as pmtiles from 'pmtiles';
import { useEffect, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAggregateStore } from '../stores/aggregateStore.js';
import { useViewStore } from '../stores/viewStore.js';

// ── PMTiles protocol registration (once at module load) ───────────────────────

const pmtilesInstance = new pmtiles.Protocol();
// tilev4 return type diverges from maplibre AddProtocolAction under
// exactOptionalPropertyTypes; cast via unknown avoids an arrow shim.
addProtocol('pmtiles', pmtilesInstance.tilev4 as unknown as AddProtocolAction);

// ── Basemap style ─────────────────────────────────────────────────────────────

const PMTILES_URL = 'pmtiles://https://tiles.openfreemap.org/planet';

// protomaps source key as literal — computed property keys break V8 hidden classes.
const BASEMAP_STYLE: maplibregl.StyleSpecification = {
  'glyphs': 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
  'layers': layers('protomaps', DARK),
  'sources': {
    'protomaps': {
      'attribution':
        '© <a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://openstreetmap.org" target="_blank">OpenStreetMap</a>',
      'type': 'vector',
      'url': PMTILES_URL
    }
  },
  'version': 8
};

// ── Tier color encoding ───────────────────────────────────────────────────────

type RgbaColorType = [number, number, number, number];

const TIER_COLORS: Record<Protocol.LeadTierType, RgbaColorType> = {
  'poison': [220, 50, 50, 200],
  'scale': [0, 200, 100, 200],
  'uncertain': [255, 140, 0, 200],
  'watchlist': [255, 200, 0, 200]
};

// Elevation scale: each record contributes 50m of height; 200 records → 10km.
// Kept visually legible at zoom 3–8.
const ELEVATION_SCALE = 50;

// ── Layer data shapes ─────────────────────────────────────────────────────────

type HeatPointType = { 'position': [number, number]; 'weight': number };
type HexDatumType = Protocol.GeoSegmentMetricsType;
type PointDatumType = Protocol.GeoSegmentMetricsType & { 'geoKind': 'provided' };

// ── Layer factory ─────────────────────────────────────────────────────────────

class LeadoLayerFactory {
  static heatmap(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const data: HeatPointType[] = pockets.map((p) => {
      return { 'position': [p.lng, p.lat], 'weight': p.score };
    });

    return new HeatmapLayer({
      'colorRange': [
        [0, 0, 255, 180],
        [0, 200, 100, 180],
        [255, 200, 0, 180],
        [255, 140, 0, 180],
        [220, 50, 50, 200]
      ],
      'data': data,
      'getPosition': (d: HeatPointType) => { const r = d.position; return r; },
      'getWeight': (d: HeatPointType) => { const r = d.weight; return r; },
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
        'getElevation': (d: HexDatumType) => { const r = d.count; return r; },
        'getFillColor': (d: HexDatumType) => { const r = TIER_COLORS[d.tier]; return r; },
        'getHexagon': (d: HexDatumType) => { const r = d.h3Cell; return r; },
        'id': 'pocket-hex',
        'opacity': 0.7,
        'pickable': true
      });
    }
    const props: H3HexagonLayerProps<HexDatumType> = {
      'coverage': 0.9,
      'data': pockets,
      'extruded': false,
      'getFillColor': (d: HexDatumType) => { const r = TIER_COLORS[d.tier]; return r; },
      'getHexagon': (d: HexDatumType) => { const r = d.h3Cell; return r; },
      'id': 'pocket-hex',
      'opacity': 0.7,
      'pickable': true
    };
    return new H3HexagonLayer(props);
  }

  static scatter(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const provided = pockets.filter((p): p is PointDatumType => {
      return p.geoKind === 'provided';
    });

    const props: ScatterplotLayerProps<PointDatumType> = {
      'data': provided,
      'getFillColor': (d: PointDatumType) => { const r = TIER_COLORS[d.tier]; return r; },
      'getPosition': (d: PointDatumType) => { return [d.lng, d.lat, 0]; },
      'getRadius': 500,
      'id': 'provided-points',
      'opacity': 0.8,
      'pickable': true,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }
}

// ── Toggle button style constants ─────────────────────────────────────────────

const TOGGLE_STYLE: React.CSSProperties = {
  'background': 'rgba(17, 17, 17, 0.85)',
  'border': '1px solid #444',
  'borderRadius': '4px',
  'color': '#ccc',
  'cursor': 'pointer',
  'fontSize': '11px',
  'fontWeight': 600,
  'padding': '5px 10px',
  'position': 'absolute',
  'right': '8px',
  'top': '8px',
  'zIndex': 10
};

// ── LeadoMap ──────────────────────────────────────────────────────────────────

type LeadoMapPropsType = {
  'onPocketClick'?: (pocketId: string) => void;
};

export function LeadoMap({ onPocketClick }: LeadoMapPropsType): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const [is3D, setIs3D] = useState(false);

  const { pockets } = useAggregateStore();
  const { viewport } = useViewStore();

  useEffect(() => {
    if (containerRef.current === null) {
      return undefined;
    }

    const map = new maplibregl.Map({
      'center': viewport.center,
      'container': containerRef.current,
      'pitch': viewport.pitch,
      'style': BASEMAP_STYLE,
      'zoom': viewport.zoom
    });

    const overlay = new MapboxOverlay({ 'interleaved': false, 'layers': [] });

    map.addControl(overlay);
    mapRef.current = map;
    overlayRef.current = overlay;

    map.on('click', (e) => {
      const features = map.queryRenderedFeatures(e.point);
      if (features.length > 0 && onPocketClick !== undefined) {
        const feature = features[0];
        const rawId: unknown = feature?.properties?.['pocketId'];
        if (typeof rawId === 'string') {
          onPocketClick(rawId);
        }
      }
    });

    return () => {
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // Rebuild layers when pockets or 3D mode changes.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (overlay === null) {
      return;
    }
    const pocketArray = Array.from(pockets.values());
    overlay.setProps({
      'layers': [
        LeadoLayerFactory.heatmap(pocketArray),
        LeadoLayerFactory.hex(pocketArray, is3D),
        LeadoLayerFactory.scatter(pocketArray)
      ]
    });
  }, [pockets, is3D]);

  // Tilt the map when entering/leaving 3D mode.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null) {
      return;
    }
    map.easeTo({ 'pitch': is3D ? 45 : 0 });
  }, [is3D]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null) {
      return;
    }
    map.flyTo({ 'center': viewport.center, 'zoom': viewport.zoom });
  }, [viewport]);

  return (
    <div style={{ 'height': '100%', 'position': 'relative', 'width': '100%' }}>
      <div
        ref={containerRef}
        style={{ 'height': '100%', 'position': 'absolute', 'width': '100%' }}
      />
      <button
        style={TOGGLE_STYLE}
        type='button'
        onClick={() => { setIs3D((prev) => { return !prev; }); }}
      >
        {is3D ? '2D' : '3D'}
      </button>
    </div>
  );
}
