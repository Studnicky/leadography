import type { GlobeViewState, MapViewState, PickingInfo } from '@deck.gl/core';

import { _GlobeView, FlyToInterpolator } from '@deck.gl/core';
import { DeckGL } from '@deck.gl/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { DeckGlobeController } from '../dpad/DeckGlobeController.js';
import { DeckMapController } from '../dpad/DeckMapController.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { StageViewCache } from '../stage/StageViewCache.js';
import { useStageController } from '../stage/useStageController.js';
import { DaypartFilter } from './DaypartFilter.js';
import { GeoFilter } from './GeoFilter.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { MapLegend } from './MapLegend.js';
import { MapLibreCanvas } from './MapLibreCanvas.js';
import { PocketGrouping } from './PocketGrouping.js';
import { TierFilter } from './TierFilter.js';
import { usePlaybackController } from './usePlaybackController.js';
import { WorldCountries } from './worldCountries.js';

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
// The architecture worldmonitor.app uses: a MapLibre vector-tile basemap for
// 2D, with deck.gl's data layers (heatmap/nodes/arcs/trips/highlight/scope)
// composited on top via `MapboxOverlay` (see MapLibreCanvas.tsx). 3D uses
// deck's own experimental `_GlobeView`, which has no MapLibre-globe
// equivalent in this stack yet, so it keeps a deck-rendered basemap
// (LeadoLayerFactory.basemap — filled land plus country outlines, see
// WorldCountries's doc for how it avoids the antimeridian fill-wrap artifact).

export function LeadoMap(): React.JSX.Element {
  const {
    cameraTarget, drilldownMapScope, mapMode, mapReady, 'palette': paletteArtifact,
    'pockets': pocketsMap, selectedDaypart, selectedPocketId, 'stagePhase': stagePhase,
    tierFilter, timeline, trips, tripsVisible
  } = useAppSelector(
    (s) => {return {
      'cameraTarget': s.cameraTarget,
      'drilldownMapScope': s.drilldownMapScope,
      'mapMode': s.mapMode,
      'mapReady': s.mapReady,
      'palette': s.palette,
      'pockets': s.pockets,
      'selectedDaypart': s.selectedDaypart,
      'selectedPocketId': s.selectedPocketId,
      'stagePhase': s.stage.phase,
      'tierFilter': s.tierFilter,
      'timeline': s.timeline,
      'trips': s.trips,
      'tripsVisible': s.tripsVisible
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  // Restore the camera position cached from a prior mount (F-T-6 step 2)
  // instead of always starting at INITIAL_VIEW_STATE — e.g. switching to
  // Graph mode and back no longer resets where the user was looking.
  const [viewState, setViewState] = useState<ViewStateType>(() => {return StageViewCache.restore() ?? INITIAL_VIEW_STATE;});
  const [currentTime, setCurrentTime] = useState(0);
  const { animTimeMs } = usePlaybackController();
  const rafRef = useRef<number | null>(null);
  const is3D = mapMode === '3d';
  const allPockets = useMemo(
    () => { const result = Array.from(pocketsMap.values()); return result; },
    [pocketsMap]
  );
  const pockets = useMemo(
    () => {
      const byDaypart = DaypartFilter.filter(allPockets, selectedDaypart);
      const result = TierFilter.filter(byDaypart, tierFilter);
      return result;
    },
    [allPockets, selectedDaypart, tierFilter]
  );
  const pocketsRef = useRef(pockets);
  pocketsRef.current = pockets;

  // Level-of-detail (F-LOD-1): `pockets` above stays the full, ungrouped set —
  // fit()/center() and the arc/evidence machinery all need TRUE per-pocket
  // extents, never a coarsened approximation. `displayPockets` is the
  // zoom-bucketed set actually handed to the layer factory: grouped into
  // coarser geohash cells while zoomed out, expanding back to individual
  // pockets once zoom reaches the data's native geohash-3 precision (see
  // PocketGrouping's module doc for the full zoom→precision table and the
  // aggregation weights). `precision` is a step function of zoom (only 3
  // possible values), so this only recomputes when zoom actually crosses a
  // breakpoint, not on every pixel of pan/zoom.
  const precision = PocketGrouping.precisionForZoom(viewState.zoom);
  const displayPockets = useMemo(
    () => {
      if (precision === null) { return pockets; }
      const { plottable, unresolvable } = GeoFilter.partition(pockets);
      return [...PocketGrouping.group(plottable, precision), ...unresolvable];
    },
    [pockets, precision]
  );

  // Camera fly-to when FLY_TO sets a target (e.g. a semantic-search hit). Gated
  // on mapReady (deck onLoad → MAP_READY): a fly-to that arrives before the map
  // is ready waits, then fires once MAP_READY flips mapReady true.
  useEffect(() => {
    const target = cameraTarget;
    if (target === null || !mapReady) {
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
  }, [cameraTarget, mapReady]);

  // rAF animation loop for TripsLayer — pure presentation, no FSM events.
  useEffect(() => {
    const cancelLoop = (): void => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    if (!tripsVisible || trips.length === 0) {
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
  }, [tripsVisible, trips]);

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

  const palette: PaletteArtifactType['rgba'] | null = paletteArtifact !== null ? paletteArtifact.rgba : null;
  // F-PERF-2: static layers (basemap/heatmap/arcs/nodes/highlight/drilldown
  // scope) are memoized on data/selection only — NOT currentTime/animTimeMs —
  // so GeoFilter.partition's full traversal, the heatmap's filter passes, and
  // the arc layer's O(30×n) nearest-neighbor search run once per genuine
  // change, not ~60x/sec during trips/timeline playback. Dynamic layers
  // (trips, timeline centroids) are cheap thin layer-prop construction and
  // recompute every render since they must reflect the per-frame clock.
  const staticLayers = useMemo(
    () => { const result = LeadoLayerFactory.buildStatic({
      'countryMesh': WorldCountries.mesh,
      'countryPolygons': WorldCountries.landPolygons,
      'drilldownMapScope': drilldownMapScope,
      'palette': palette,
      'pockets': displayPockets,
      // 2D's basemap comes from MapLibreCanvas's vector tiles, not a deck
      // layer — only the 3D globe needs LeadoLayerFactory's own basemap.
      'renderBasemap': is3D,
      'selectedPocketId': selectedPocketId
    }); return result; },
    [displayPockets, drilldownMapScope, is3D, palette, selectedPocketId]
  );
  const dynamicLayers = LeadoLayerFactory.buildDynamic({
    'animTimeMs': animTimeMs,
    'currentTime': currentTime,
    'palette': palette,
    'timeline': timeline,
    'trips': trips,
    'tripsVisible': tripsVisible
  });
  // Not memoized: dynamicLayers is already a fresh array every render (it
  // must reflect the per-frame clock), so wrapping this concat in its own
  // useMemo would just add bookkeeping cost with no memoization benefit.
  const layers = [...staticLayers, ...dynamicLayers];
  // Only the 3D branch renders through deck's own <DeckGL views=...>; 2D
  // renders through MapLibreCanvas instead (see the render below), so this
  // view is only ever constructed for the globe.
  const globeView = useMemo(() => { return new _GlobeView({ 'id': 'globe' }); }, []);

  const handlePocketClick = useCallback((info: PickingInfo) => {
    const id = LeadoLayerFactory.pickedPocketId(info);
    // A LOD group marker (PocketGrouping.group's synthetic `grp:` id) has no
    // matching worker-side pocket — evidence/drilldown/select would just
    // look up an id the worker has never seen. Zooming in (LOD's own
    // zoom-driven expansion) is how a group's individual pockets surface;
    // a click on the group itself is a no-op rather than a dead dispatch.
    if (id !== null && PocketGrouping.isGroupPocketId(id)) {
      return;
    }
    if (id !== null) {
      dispatchRef.current({ 'pocketId': id, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
      dispatchRef.current({ 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': id, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
      dispatchRef.current({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' });
    }
  }, []);

  const handleMapReady = useCallback(() => { dispatchRef.current({ 'type': 'MAP_READY' }); }, []);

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

  // Write-through the camera position on every change (F-T-6 step 2) so a
  // later remount (switching to Graph mode and back) can restore it.
  useEffect(() => {
    StageViewCache.save(viewState);
  }, [viewState]);

  // Invalidate the cached camera on any dataset-mutating event (F-T-6 step
  // 3) — reset to a re-fit-to-data-extent (the same fit() the D-pad's
  // "Center on data" calls), never a bare INITIAL_VIEW_STATE that may no
  // longer relate to where the data actually is. RETUNE re-scores the SAME
  // records through the same 'aggregate:delta' worker message AGGREGATE_DELTA
  // itself is built from, so neither a pockets-reference nor an
  // AGGREGATE_DELTA-fired check can distinguish "data added/removed" from
  // "data rescored" — this instead watches two signals genuinely observable
  // without a new machine field: `stage.phase` reaching 'idle' (CLEARED — no
  // data at all, matching the finding's `CLEAR`/`AGGREGATE_DELTA` mandate)
  // and reaching 'ready' from a non-ready phase (a real ingest cycle just
  // finished). Falling pocket count (`SET_CAP` eviction, the finding's
  // "evaluate" item — see this task's report for the recommendation and the
  // AGGREGATE_DELTA-reducer gap found along the way) also invalidates.
  const prevStagePhaseRef = useRef(stagePhase);
  const prevPocketCountRef = useRef(pocketsMap.size);
  useEffect(() => {
    const prevPhase = prevStagePhaseRef.current;
    const prevCount = prevPocketCountRef.current;
    prevStagePhaseRef.current = stagePhase;
    prevPocketCountRef.current = pocketsMap.size;

    if (stagePhase === 'idle' && prevPhase !== 'idle') {
      StageViewCache.invalidate();
      setViewState(INITIAL_VIEW_STATE);
      return;
    }

    const justFinishedLoading = stagePhase === 'ready' && prevPhase !== 'ready';
    const pocketCountDecreased = pocketsMap.size < prevCount;
    if (justFinishedLoading || pocketCountDecreased) {
      StageViewCache.invalidate();
      const ctrl = is3D ? globeController : mapController;
      ctrl.fit();
    }
  }, [stagePhase, pocketsMap.size, is3D, globeController, mapController]);

  return (
    <div style={CONTAINER_STYLE}>
      {is3D ? (
        <DeckGL
          controller={true}
          layers={layers}
          onClick={handlePocketClick}
          onLoad={handleMapReady}
          onViewStateChange={(params) => { setViewState(params.viewState); }}
          viewState={viewState}
          views={globeView}
        />
      ) : (
        <MapLibreCanvas
          layers={layers}
          onClick={handlePocketClick}
          onLoad={handleMapReady}
          onViewStateChange={(next) => { setViewState(next); }}
          palette={palette}
          viewState={viewState}
        />
      )}
      <MapLegend />
    </div>
  );
}
