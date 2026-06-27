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
import { useEffect, useRef } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── PMTiles registration ──────────────────────────────────────────────────────

const pmtilesInstance = new pmtiles.Protocol();
addProtocol('pmtiles', pmtilesInstance.tilev4 as unknown as AddProtocolAction);

// ── Basemap style ─────────────────────────────────────────────────────────────

const PMTILES_URL = 'pmtiles://https://tiles.openfreemap.org/planet';

const BASEMAP_STYLE: maplibregl.StyleSpecification = {
  'glyphs': 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
  'layers': layers('protomaps', DARK),
  'sources': {
    'protomaps': {
      'attribution': '© OpenFreeMap © OpenStreetMap',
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

const ELEVATION_SCALE = 50;

// ── Layer data shapes ─────────────────────────────────────────────────────────

type HeatPointType = { 'position': [number, number]; 'weight': number };
type HexDatumType = Protocol.GeoSegmentMetricsType;
type PointDatumType = Protocol.GeoSegmentMetricsType & { 'geoType': 'provided' };

// ── Layer factory (module-private) ────────────────────────────────────────────

class LeadoLayerFactory {
  static heatmap(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const data: HeatPointType[] = pockets.map((p) => {return {
      'position': [p.lng, p.lat],
      'weight': p.score
    };});
    return new HeatmapLayer({
      'colorRange': [
        [0, 0, 255, 180],
        [0, 200, 100, 180],
        [255, 200, 0, 180],
        [255, 140, 0, 180],
        [220, 50, 50, 200]
      ],
      'data': data,
      'getPosition': (d: HeatPointType) => { const result = d.position; return result; },
      'getWeight': (d: HeatPointType) => { const result = d.weight; return result; },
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
        'getElevation': (d: HexDatumType) => { const result = d.count; return result; },
        'getFillColor': (d: HexDatumType) => { const result = TIER_COLORS[d.tier]; return result; },
        'getHexagon': (d: HexDatumType) => { const result = d.h3Cell; return result; },
        'id': 'pocket-hex',
        'opacity': 0.7,
        'pickable': true
      });
    }
    const props: H3HexagonLayerProps<HexDatumType> = {
      'coverage': 0.9,
      'data': pockets,
      'extruded': false,
      'getFillColor': (d: HexDatumType) => { const result = TIER_COLORS[d.tier]; return result; },
      'getHexagon': (d: HexDatumType) => { const result = d.h3Cell; return result; },
      'id': 'pocket-hex',
      'opacity': 0.7,
      'pickable': true
    };
    return new H3HexagonLayer(props);
  }

  static scatter(pockets: Protocol.GeoSegmentMetricsType[]): Layer {
    const provided = pockets.filter((p): p is PointDatumType => {return p.geoType === 'provided';});
    const props: ScatterplotLayerProps<PointDatumType> = {
      'data': provided,
      'getFillColor': (d: PointDatumType) => { const result = TIER_COLORS[d.tier]; return result; },
      'getPosition': (d: PointDatumType) => {return [d.lng, d.lat, 0];},
      'getRadius': 500,
      'id': 'provided-points',
      'opacity': 0.8,
      'pickable': true,
      'radiusUnits': 'meters'
    };
    return new ScatterplotLayer(props);
  }
}

// ── LeadoMap ──────────────────────────────────────────────────────────────────

export function LeadoMap(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  const is3D = state.mapMode === '3d';

  // Map init — runs once on mount
  useEffect(() => {
    if (containerRef.current === null) {return undefined;}
    const map = new maplibregl.Map({
      'center': [-98.35, 39.5],
      'container': containerRef.current,
      'pitch': 0,
      'style': BASEMAP_STYLE,
      'zoom': 3
    });
    const overlay = new MapboxOverlay({ 'interleaved': false, 'layers': [] });
    map.addControl(overlay);
    mapRef.current = map;
    overlayRef.current = overlay;

    map.on('click', (e) => {
      const features = map.queryRenderedFeatures(e.point);
      const feature = features[0];
      const rawId: unknown = feature?.properties?.['pocketId'];
      if (typeof rawId === 'string') {
        dispatchRef.current({ 'pocketId': rawId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
        dispatchRef.current({ 'groupBy': undefined, 'pocketId': rawId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
      }
    });

    return () => {
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // Rebuild layers when pockets or 3D mode changes
  useEffect(() => {
    const overlay = overlayRef.current;
    if (overlay === null) {return;}
    const pocketArray = Array.from(state.pockets.values());
    overlay.setProps({
      'layers': [
        LeadoLayerFactory.heatmap(pocketArray),
        LeadoLayerFactory.hex(pocketArray, is3D),
        LeadoLayerFactory.scatter(pocketArray)
      ]
    });
  }, [state.pockets, is3D]);

  // Tilt on 3D mode change
  useEffect(() => {
    const map = mapRef.current;
    if (map === null) {return;}
    map.easeTo({ 'pitch': is3D ? 45 : 0 });
  }, [is3D]);

  return (
    <div style={{ 'height': '100%', 'position': 'relative', 'width': '100%' }}>
      <div ref={containerRef} style={{ 'height': '100%', 'position': 'absolute', 'width': '100%' }} />
      <button
        type='button'
        onClick={() => { const result = dispatch({ 'mode': is3D ? '2d' : '3d', 'type': 'SET_MAP_MODE' }); return result; }}
      >
        {is3D ? '2D' : '3D'}
      </button>
    </div>
  );
}
