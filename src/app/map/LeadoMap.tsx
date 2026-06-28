import { MapboxOverlay } from '@deck.gl/mapbox';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { DarkBasemapStyle } from './DarkBasemapStyle.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { MapCamera } from './MapCamera.js';

// MapLibre's own hosted demo style — a self-contained world basemap served by
// the MapLibre project: no API key, no third-party tiles.
const BASEMAP_STYLE = 'https://demotiles.maplibre.org/style.json';

// ── Button style ──────────────────────────────────────────────────────────────
// Inline style object kept stable outside the component to avoid recreating
// it on every render (V8 hidden-class stability).

const TOGGLE_STYLE: React.CSSProperties = {
  'background': 'rgba(4, 8, 15, 0.85)',
  'border': '1px solid #1a3050',
  'borderRadius': '4px',
  'color': '#4a8abf',
  'cursor': 'pointer',
  'fontFamily': 'monospace',
  'fontSize': '11px',
  'fontWeight': 'bold',
  'letterSpacing': '0.08em',
  'padding': '6px 14px',
  'position': 'absolute',
  'right': '12px',
  'textTransform': 'uppercase',
  'top': '12px',
  'zIndex': 10
};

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

  // Map init — runs once on mount.
  useEffect(() => {
    if (containerRef.current === null) {
      return undefined;
    }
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

    // External map lifecycle → FSM bus. The style being loaded is an async event;
    // forward it as MAP_READY so the projection effect runs in deterministic order
    // (never before the style is ready), rather than via an ad-hoc map callback.
    map.on('load', () => {
      DarkBasemapStyle.apply(map);
      dispatchRef.current({ 'type': 'MAP_READY' });
    });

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

  // Rebuild deck.gl layers when pockets, 3D mode, or selected pocket changes.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (overlay === null) {
      return;
    }
    const pocketArray = Array.from(state.pockets.values());
    overlay.setProps({ 'layers': LeadoLayerFactory.build(pocketArray, is3D, state.selectedPocketId) });
  }, [state.pockets, is3D, state.selectedPocketId]);

  // Globe projection + camera transition when mode changes — gated on mapReady
  // (set by MAP_READY) so setProjection never runs before the style has loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !state.mapReady) {
      return;
    }
    if (is3D) {
      MapCamera.to3D(map);
    } else {
      MapCamera.to2D(map);
    }
  }, [is3D, state.mapReady]);

  // Fly camera to cameraTarget when set via FLY_TO dispatch.
  useEffect(() => {
    const map = mapRef.current;
    const target = state.cameraTarget;
    if (map === null || target === null) {
      return;
    }
    map.flyTo({ 'center': [target.lng, target.lat], 'duration': 1500, 'zoom': target.zoom });
  }, [state.cameraTarget]);

  return (
    <div style={{ 'height': '100%', 'position': 'relative', 'width': '100%' }}>
      <div ref={containerRef} style={{ 'height': '100%', 'position': 'absolute', 'width': '100%' }} />
      <button
        type='button'
        style={TOGGLE_STYLE}
        onClick={() => {
          const result = dispatch({ 'mode': is3D ? '2d' : '3d', 'type': 'SET_MAP_MODE' });
          return result;
        }}
      >
        {is3D ? '2D' : '3D'}
      </button>
    </div>
  );
}
