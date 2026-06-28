import type { GlobeViewState, MapViewState, PickingInfo } from '@deck.gl/core';

import { _GlobeView, FlyToInterpolator, MapView } from '@deck.gl/core';
import { DeckGL } from '@deck.gl/react';
import { useEffect, useRef, useState } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { WORLD_COUNTRIES } from './worldCountries.js';

// ── View state ──────────────────────────────────────────────────────────────
// One view state drives both views: MapView (2D mercator) and _GlobeView (3D
// globe). The globe ignores pitch/bearing; the transition fields drive FLY_TO.

type ViewStateType = GlobeViewState | MapViewState;

const INITIAL_VIEW_STATE: ViewStateType = {
  'bearing': 0,
  'latitude': 20,
  'longitude': 0,
  'pitch': 0,
  'zoom': 1.2
};

// ── Toggle button style (stable reference) ────────────────────────────────────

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

const CONTAINER_STYLE: React.CSSProperties = {
  'background': '#04080f',
  // Concrete height so the deck.gl canvas has a size to render into (the app
  // shell has no fixed layout yet); viewport-relative keeps it large and stable.
  'height': '72vh',
  'minHeight': '480px',
  'position': 'relative',
  'width': '100%'
};

// ── LeadoMap ──────────────────────────────────────────────────────────────────
// deck.gl renderer (the architecture worldmonitor uses): MapView for 2D, the
// experimental _GlobeView for 3D. The basemap and data are all deck layers, so
// the overlays project correctly on the globe and scale with zoom (LOD).

export function LeadoMap(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  const [viewState, setViewState] = useState<ViewStateType>(INITIAL_VIEW_STATE);
  const is3D = state.mapMode === '3d';
  const pockets = Array.from(state.pockets.values());
  const pocketsRef = useRef(pockets);
  pocketsRef.current = pockets;

  // Camera fly-to when FLY_TO sets a target (e.g. a semantic-search hit). Gated
  // on mapReady (deck onLoad → MAP_READY): a fly-to that arrives before the map
  // is ready waits, then fires once MAP_READY flips mapReady true.
  useEffect(() => {
    const target = state.cameraTarget;
    if (target === null || !state.mapReady) {
      return;
    }
    setViewState((prev) => {
      return {
        ...prev,
        'latitude': target.lat,
        'longitude': target.lng,
        'transitionDuration': 1500,
        'transitionInterpolator': new FlyToInterpolator(),
        'zoom': target.zoom
      };
    });
  }, [state.cameraTarget, state.mapReady]);

  // Globe and mercator use different zoom scales — reframe on mode change. On the
  // globe, center on the data's centroid so the nodes face front; the flat map
  // shows the whole world.
  useEffect(() => {
    setViewState((prev) => {
      if (!is3D) {
        return { ...prev, 'transitionDuration': 600, 'zoom': 1.2 };
      }
      const ps = pocketsRef.current;
      const lat = ps.length > 0 ? ps.reduce((s, p) => { return s + p.lat; }, 0) / ps.length : prev.latitude;
      const lng = ps.length > 0 ? ps.reduce((s, p) => { return s + p.lng; }, 0) / ps.length : prev.longitude;
      return { ...prev, 'latitude': lat, 'longitude': lng, 'transitionDuration': 600, 'zoom': 0.4 };
    });
  }, [is3D]);

  const layers = LeadoLayerFactory.build({
    'countries': WORLD_COUNTRIES,
    'pockets': pockets,
    'selectedPocketId': state.selectedPocketId
  });
  const view = is3D ? new _GlobeView({ 'id': 'globe' }) : new MapView({ 'id': 'map' });

  return (
    <div style={CONTAINER_STYLE}>
      <DeckGL
        controller={true}
        layers={layers}
        onClick={(info: PickingInfo) => {
          const id = LeadoLayerFactory.pickedPocketId(info);
          if (id !== null) {
            dispatchRef.current({ 'pocketId': id, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
            dispatchRef.current({ 'groupBy': undefined, 'pocketId': id, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
          }
        }}
        onLoad={() => { dispatchRef.current({ 'type': 'MAP_READY' }); }}
        onViewStateChange={(params) => { setViewState(params.viewState); }}
        viewState={viewState}
        views={view}
      />
      <button
        onClick={() => { const result = dispatch({ 'mode': is3D ? '2d' : '3d', 'type': 'SET_MAP_MODE' });
          return result; }}
        style={TOGGLE_STYLE}
        type='button'
      >
        {is3D ? '2D' : '3D'}
      </button>
    </div>
  );
}
