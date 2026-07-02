import type { GlobeViewState, MapViewState, PickingInfo } from '@deck.gl/core';

import { _GlobeView, FlyToInterpolator, MapView } from '@deck.gl/core';
import { DeckGL } from '@deck.gl/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { DeckGlobeController } from '../dpad/DeckGlobeController.js';
import { DeckMapController } from '../dpad/DeckMapController.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { useStageController } from '../stage/useStageController.js';
import { DaypartFilter } from './DaypartFilter.js';
import { GeoFilter } from './GeoFilter.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { MapLegend } from './MapLegend.js';
import { usePlaybackController } from './usePlaybackController.js';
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

// ── Haversine-based transition duration ────────────────────────────────────
// Short hops animate faster than long ones. Scales 0 km → 0 ms (min 150),
// ~20 000 km (half circumference) → 1 200 ms.
function flyDuration(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number): number => { return d * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(150, Math.min(1200, distKm / 20000 * 1200));
}

const CONTAINER_STYLE: React.CSSProperties = {
  'background': 'var(--background)',
  'height': '100%',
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
  const [currentTime, setCurrentTime] = useState(0);
  const { animTimeMs } = usePlaybackController();
  const rafRef = useRef<number | null>(null);
  const is3D = state.mapMode === '3d';
  const allPockets = useMemo(
    () => { const result = Array.from(state.pockets.values()); return result; },
    [state.pockets]
  );
  const pockets = useMemo(
    () => { const result = DaypartFilter.filter(allPockets, state.selectedDaypart); return result; },
    [allPockets, state.selectedDaypart]
  );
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

  // rAF animation loop for TripsLayer — pure presentation, no FSM events.
  useEffect(() => {
    const cancelLoop = (): void => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    const trips = state.trips;
    const visible = state.tripsVisible;
    if (!visible || trips.length === 0) {
      cancelLoop();
      return cancelLoop;
    }

    const startMs = Math.min(...trips.map((t) => { const result = t.startMs;
      return result; }));
    const endMs = Math.max(...trips.map((t) => { const result = t.endMs;
      return result; }));
    const TRAIL = 3_600_000;
    const windowMs = endMs - startMs + TRAIL;
    // Animate at 1 day per second of real time
    const RATE = 86_400_000;
    const startRealMs = Date.now();
    const startRelMs = 0;

    const tick = (): void => {
      const elapsed = (Date.now() - startRealMs) * RATE / 1000;
      const rel = startMs + (startRelMs + elapsed) % windowMs;
      setCurrentTime(rel);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return cancelLoop;
  }, [state.tripsVisible, state.trips]);

  // Globe and mercator use different zoom scales — reframe on mode change. On the
  // globe, center on the data's centroid so the nodes face front; the flat map
  // shows the whole world.
  useEffect(() => {
    setViewState((prev) => {
      const prevLat = (prev as { 'latitude'?: number }).latitude ?? 20;
      const prevLng = (prev as { 'longitude'?: number }).longitude ?? 0;
      if (!is3D) {
        return { ...prev, 'transitionDuration': flyDuration(prevLat, prevLng, prevLat, 0), 'transitionInterpolator': new FlyToInterpolator(), 'zoom': 1.2 };
      }
      const ps = GeoFilter.partition(pocketsRef.current).plottable;
      const lat = ps.length > 0 ? ps.reduce((s, p) => { return s + p.lat; }, 0) / ps.length : prevLat;
      const lng = ps.length > 0 ? ps.reduce((s, p) => { return s + p.lng; }, 0) / ps.length : prevLng;
      return { ...prev, 'latitude': lat, 'longitude': lng, 'transitionDuration': flyDuration(prevLat, prevLng, lat, lng), 'transitionInterpolator': new FlyToInterpolator(), 'zoom': 0.4 };
    });
  }, [is3D]);

  const palette: PaletteArtifactType['rgba'] | null = state.palette !== null ? state.palette.rgba : null;
  const layers = useMemo(
    () => { const result = LeadoLayerFactory.build({
      'animTimeMs': animTimeMs,
      'countries': WORLD_COUNTRIES,
      'currentTime': currentTime,
      'drilldownMapScope': state.drilldownMapScope,
      'palette': palette,
      'pockets': pockets,
      'selectedPocketId': state.selectedPocketId,
      'timeline': state.timeline,
      'trips': state.trips,
      'tripsVisible': state.tripsVisible
    }); return result; },
    [animTimeMs, currentTime, is3D, state.drilldownMapScope, palette, pockets, state.selectedPocketId, state.timeline, state.trips, state.tripsVisible]
  );
  const view = useMemo(
    () => {return is3D ? new _GlobeView({ 'id': 'globe' }) : new MapView({ 'id': 'map', 'repeat': true });},
    [is3D]
  );

  const setViewStateFn = useCallback(
    (updater: (prev: ViewStateType) => ViewStateType) => { setViewState(updater); },
    []
  );

  const mapController = useMemo(
    () => {return new DeckMapController(
      setViewStateFn,
      () => { const result = pocketsRef.current; return result; }
    );},
    [setViewStateFn]
  );

  const globeController = useMemo(
    () => {return new DeckGlobeController(
      setViewStateFn,
      () => { const result = pocketsRef.current; return result; }
    );},
    [setViewStateFn]
  );

  const stageController = useStageController();
  useEffect(() => {
    const ctrl = is3D ? globeController : mapController;
    stageController?.set(ctrl);
    return () => { stageController?.set(null); };
  }, [is3D, mapController, globeController, stageController]);

  return (
    <div style={CONTAINER_STYLE}>
      <DeckGL
        controller={true}
        layers={layers}
        onClick={(info: PickingInfo) => {
          const id = LeadoLayerFactory.pickedPocketId(info);
          if (id !== null) {
            dispatchRef.current({ 'pocketId': id, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
            dispatchRef.current({ 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': id, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
            dispatchRef.current({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' });
          }
        }}
        onLoad={() => { dispatchRef.current({ 'type': 'MAP_READY' }); }}
        onViewStateChange={(params) => { setViewState(params.viewState); }}
        viewState={viewState}
        views={view}
      />
      <MapLegend />
    </div>
  );
}
