import type { GlobeViewState, Layer, MapViewState, PickingInfo } from '@deck.gl/core';

import { _GlobeView, FlyToInterpolator, WebMercatorViewport } from '@deck.gl/core';
import { DeckGL } from '@deck.gl/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';

import { DeckGlobeController } from '../dpad/DeckGlobeController.js';
import { DeckMapController } from '../dpad/DeckMapController.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { Pluralize } from '../lib/Pluralize.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { StageViewCache } from '../stage/StageViewCache.js';
import { useStageController } from '../stage/useStageController.js';
import { CountryGeoIndex } from './CountryGeoIndex.js';
import { GeoFilter } from './GeoFilter.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { MapLegend } from './MapLegend.js';
import { MapLibreCanvas } from './MapLibreCanvas.js';
import { MapOverlayControl } from './MapOverlayControl.js';
import { MapStatRail } from './MapStatRail.js';
import { PocketGrouping } from './PocketGrouping.js';
import { PocketLayerSelection } from './PocketLayerSelection.js';
import { PulseGate } from './PulseGate.js';
import { useGeohashLodLevel } from './useGeohashLodLevel.js';
import { usePlaybackController } from './usePlaybackController.js';
import { WorldCountries } from './worldCountries.js';

// ── Record-level LOD tier (F-map-lod-1) ──────────────────────────────────────
// Pockets are aggregates (see PocketGrouping's module doc for the zoom→LOD
// grouping table below native precision-3). Below native pockets there is one
// further tier: the map fetches and renders INDIVIDUAL RECORDS once the user
// zooms this far in, so the trust story ("every number traces to real rows")
// holds all the way down. Debounced so a fast zoom/pan doesn't fire a request
// per frame; results are cached per (pocketId-set) so re-crossing the same
// viewport doesn't refetch.
const RECORD_LOD_ZOOM_THRESHOLD = 8;
const RECORD_LOD_DEBOUNCE_MS = 400;
// Standard cluster UX — clicking a LOD group marker flies/zooms into its
// extent instead of a silent no-op. Just past PocketGrouping's own
// "ungrouped" breakpoint (zoom >= 5) so the fly-to always lands the group's
// members as real, individually-clickable pockets, regardless of which
// grouping tier (precision 1 or 2) the click originated from.
const GROUP_REVEAL_ZOOM = 5.5;

// Same cursor-affordance fix as MapLibreCanvas's MapboxOverlay, for the 3D
// globe's own <DeckGL> element — deck's default getCursor ignores hover
// state entirely, so no pickable marker showed a pointer cursor.
function pointerOnHoverCursor({ isDragging, isHovering }: { 'isDragging': boolean; 'isHovering': boolean }): string {
  if (isDragging) { return 'grabbing'; }
  return isHovering ? 'pointer' : 'grab';
}
// Stacked below the map legend toggle (topPx 12, height 36) — matches the
// "12 + 36 + 8 = 56" stacking rhythm MapOverlayControl's doc already documents.
const RECORD_LOD_CHIP_TOP_PX = 56;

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

// Retina/HiDPI displays (devicePixelRatio 2-3) otherwise render the globe's
// heatmap/basemap-texture/GeoJsonLayer fragment work at 4-9x the pixel count
// of a standard display every frame — the single biggest per-frame GPU cost
// during pan/rotate. Capping it trades a small amount of sharpness (still
// sharp enough at 1.5x) for materially cheaper frames; deck.gl's 2D MapView
// doesn't need this because MapLibre's own vector-tile basemap (not a deck
// layer) does the heavy per-pixel work there instead.
const GLOBE_MAX_DEVICE_PIXEL_RATIO = 1.5;

// ── LeadoMap ──────────────────────────────────────────────────────────────────
// The architecture worldmonitor.app uses: a MapLibre vector-tile basemap for
// 2D, with deck.gl's data layers (heatmap/nodes/arcs/trips/highlight/scope)
// composited on top via `MapboxOverlay` (see MapLibreCanvas.tsx). 3D uses
// deck's own experimental `_GlobeView`, which has no MapLibre-globe
// equivalent in this stack yet, so it keeps a deck-rendered basemap
// (LeadoLayerFactory.basemap — a real equirectangular Earth texture curved
// onto the sphere via BitmapLayer, plus country-outline overlay; see
// WorldCountries's doc for how the outline avoids the antimeridian
// fill-wrap artifact). This is the same "one pre-baked texture on the
// sphere" technique worldmonitor's globe.gl (Three.js) renderer uses —
// deck.gl's GlobeViewport auto-subdivides BitmapLayer to curve correctly on
// the globe, so this stays on deck.gl rather than adopting a second
// rendering library just for that capability.

export function LeadoMap({ isLocked = false }: { readonly 'isLocked'?: boolean }): React.JSX.Element {
  const {
    'anomalies': anomalies, cameraTarget, drilldownConfig, drilldownMapScope, drilldownScope, geohashLod, groupBy, layerVisibility, mapMode, mapReady, 'palette': paletteArtifact,
    'pockets': pocketsMap, selectedPocketId, 'stagePhase': stagePhase,
    timeline, trips, tripsVisible
  } = useAppSelector(
    (s) => {return {
      'anomalies': s.anomalies,
      'cameraTarget': s.cameraTarget,
      'drilldownConfig': s.drilldownConfig,
      'drilldownMapScope': s.drilldownMapScope,
      'drilldownScope': s.drilldownScope,
      'geohashLod': s.geohashLod,
      'groupBy': s.groupBy,
      'layerVisibility': s.layerVisibility,
      'mapMode': s.mapMode,
      'mapReady': s.mapReady,
      'palette': s.palette,
      'pockets': s.pockets,
      'selectedPocketId': s.selectedPocketId,
      'stagePhase': s.stage.phase,
      'timeline': s.timeline,
      'trips': s.trips,
      'tripsVisible': s.tripsVisible
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const isLockedRef = useRef(false);
  isLockedRef.current = isLocked;
  const groupByRef = useRef(groupBy);
  groupByRef.current = groupBy;
  const drilldownConfigRef = useRef(drilldownConfig);
  drilldownConfigRef.current = drilldownConfig;
  const activeDateWindow = useMemo(
    () => { const result = DrilldownScope.dateWindowFromConfig(drilldownConfig); return result; },
    [drilldownConfig]
  );

  // Restore the camera position cached from a prior mount (F-T-6 step 2)
  // instead of always starting at INITIAL_VIEW_STATE — e.g. switching to
  // Graph mode and back no longer resets where the user was looking.
  const [viewState, setViewState] = useState<ViewStateType>(() => {return StageViewCache.restore() ?? INITIAL_VIEW_STATE;});
  // Whether THIS mount restored a real cached camera — used below to skip
  // the [is3D] reframe effect's mandatory first run (React always runs a
  // fresh effect once on mount, whether or not its deps "changed"), which
  // otherwise unconditionally overwrote the just-restored camera with a
  // hardcoded zoom on every Graph → 2D mode switch.
  const restoredCameraOnMountRef = useRef(StageViewCache.restore() !== null);
  const [currentTime, setCurrentTime] = useState(0);
  const { animTimeMs } = usePlaybackController();
  const rafRef = useRef<number | null>(null);
  const is3D = mapMode === '3d';
  const allPockets = useMemo(
    () => { const result = Array.from(pocketsMap.values()); return result; },
    [pocketsMap]
  );
  const [windowedDensities, setWindowedDensities] = useState<Protocol.WindowedPocketDensityType[] | null>(null);
  useEffect(() => {
    if (activeDateWindow.start === null || activeDateWindow.end === null) {
      setWindowedDensities(null);
      return undefined;
    }
    const start = activeDateWindow.start;
    const end = activeDateWindow.end;
    const timer = setTimeout(() => {
      queryClientRef.current.windowedPockets({ 'end': end, 'start': start })
        .then((result) => { setWindowedDensities(result.densities); })
        .catch(() => { /* leave the last-known windowed densities in place on error */ });
    }, RECORD_LOD_DEBOUNCE_MS);
    return () => { clearTimeout(timer); };
  }, [activeDateWindow]);
  const pockets = useMemo(
    () => {
      const scopeFiltered = PocketLayerSelection.apply(allPockets, drilldownScope);
      if (windowedDensities === null) {
        return scopeFiltered;
      }
      const activePocketIds = new Set(windowedDensities.map((pocket) => { return pocket.pocketId; }));
      const result = scopeFiltered.filter((pocket) => { return activePocketIds.has(pocket.pocketId); });
      return result;
    },
    [allPockets, drilldownScope, windowedDensities]
  );
  const pocketsRef = useRef(pockets);
  pocketsRef.current = pockets;
  // Read inside handleMapClick's toggle logic (F-geo-select) — the handler
  // is a stable useCallback([]) so it needs a ref, same pattern as pocketsRef.
  const drilldownScopeRef = useRef(drilldownScope);
  drilldownScopeRef.current = drilldownScope;

  // Level-of-detail (F-LOD-1): `pockets` above stays the drilldown-scoped set
  // after the active date window is applied. fit()/center() and the
  // arc/evidence machinery still need TRUE per-pocket extents, never a
  // coarsened approximation. `displayPockets` is the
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

  // Real (non-synthetic) pocketId → pocket lookup for campaign-association arc
  // endpoint resolution (F-map-lod-2) — distinct from `displayPockets` above,
  // which may be LOD-grouped into synthetic `grp:` ids that never match a real
  // association's pocketId.
  const pocketLookup = useMemo(
    () => { const result = new Map(pockets.map((p) => { return [p.pocketId, p] as const; })); return result; },
    [pockets]
  );

  const queryClient = useQueryClient();
  const queryClientRef = useRef(queryClient);
  queryClientRef.current = queryClient;

  // Campaign-association arcs (F-map-lod-2) — fetched from the worker's
  // cross-upload spend/click accumulator, not derived client-side. Refetched
  // whenever the stage reaches 'ready' (a full ingest cycle has just landed)
  // and cleared on CLEARED (stagePhase 'idle').
  const [associations, setAssociations] = useState<Protocol.ArcAssociationType[]>([]);
  useEffect(() => {
    if (stagePhase === 'idle') {
      setAssociations([]);
      return undefined;
    }
    if (stagePhase !== 'ready') {
      return undefined;
    }
    let cancelled = false;
    queryClientRef.current.arcAssociations()
      .then((result) => {
        if (!cancelled) { setAssociations(result.associations); }
      })
      .catch(() => { /* leave the last-known associations in place on error */ });
    return () => { cancelled = true; };
  }, [stagePhase, pocketsMap.size]);

  // Record-level LOD tier (F-map-lod-1) — individual record points for the
  // pockets visible in the viewport once zoom crosses RECORD_LOD_ZOOM_THRESHOLD.
  const [viewportRecords, setViewportRecords] = useState<Protocol.RecordPointType[]>([]);
  const [viewportRecordsInfo, setViewportRecordsInfo] = useState<{ 'returned': number; 'total': number } | null>(null);
  const viewportRecordsCacheRef = useRef<Map<string, { 'points': Protocol.RecordPointType[]; 'returned': number; 'total': number }>>(new Map());

  useEffect(() => {
    if (viewState.zoom < RECORD_LOD_ZOOM_THRESHOLD) {
      setViewportRecords([]);
      setViewportRecordsInfo(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      let bounds: [number, number, number, number];
      try {
        bounds = new WebMercatorViewport({
          'height': window.innerHeight,
          'latitude': viewState.latitude,
          'longitude': viewState.longitude,
          'width': window.innerWidth,
          'zoom': viewState.zoom
        }).getBounds();
      } catch {
        return;
      }
      const [minLng, minLat, maxLng, maxLat] = bounds;
      const { plottable } = GeoFilter.partition(pocketsRef.current);
      const visiblePocketIds = [...new Set(
        plottable
          .filter((p) => { return p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat; })
          .map((p) => { const result = p.pocketId; return result; })
      )].sort();

      if (visiblePocketIds.length === 0) {
        setViewportRecords([]);
        setViewportRecordsInfo(null);
        return;
      }

      const cacheKey = `${visiblePocketIds.join('|')}|${activeDateWindow.start ?? ''}|${activeDateWindow.end ?? ''}`;
      const cached = viewportRecordsCacheRef.current.get(cacheKey);
      if (cached !== undefined) {
        setViewportRecords(cached.points);
        setViewportRecordsInfo({ 'returned': cached.returned, 'total': cached.total });
        return;
      }

      queryClientRef.current.viewportRecords({ 'dateWindow': activeDateWindow, 'pocketIds': visiblePocketIds })
        .then((result) => {
          viewportRecordsCacheRef.current.set(cacheKey, { 'points': result.points, 'returned': result.returned, 'total': result.total });
          setViewportRecords(result.points);
          setViewportRecordsInfo({ 'returned': result.returned, 'total': result.total });
        })
        .catch(() => { /* leave the last-known viewport records in place on error */ });
    }, RECORD_LOD_DEBOUNCE_MS);
    return () => { clearTimeout(timer); };
  }, [activeDateWindow, viewState]);

  // Geohash-precision LOD aggregation tiers (F-map-geohash-lod) — coarse and
  // fine cell layers, each independently toggle-gated by MapLegend and
  // debounce-fetched by useGeohashLodLevel from the current viewport.
  const coarseCells = useGeohashLodLevel({
    'enabled': geohashLod.coarse,
    'precision': 2,
    'queryClient': queryClient,
    'viewState': viewState
  });
  const fineCells = useGeohashLodLevel({
    'enabled': geohashLod.fine,
    'precision': 4,
    'queryClient': queryClient,
    'viewState': viewState
  });

  // Gated pulse animation (F-map-pulse) — pulses a stroked ring over pockets
  // carrying a newly-detected critical/high-severity anomaly (PulseGate's
  // module doc). The setInterval driving the pulse clock only runs while
  // PulseGate says the gate is open, and self-terminates once its cooldown
  // expires — zero idle cost when nothing is notable.
  const pulseGateRef = useRef(new PulseGate());
  const seenAnomalyKeysRef = useRef<Set<string>>(new Set());
  const pulseIntervalRef = useRef<number | null>(null);
  const [pulseTimeMs, setPulseTimeMs] = useState<number | null>(null);

  useEffect(() => {
    const now = Date.now();
    const nextKeys = new Set<string>();
    let sawNewQualifying = false;
    for (const a of anomalies) {
      const key = `${a.category}|${a.metric}|${a.pocketId}`;
      nextKeys.add(key);
      if ((a.severity === 'critical' || a.severity === 'high') && !seenAnomalyKeysRef.current.has(key)) {
        sawNewQualifying = true;
      }
    }
    seenAnomalyKeysRef.current = nextKeys;
    if (sawNewQualifying) {
      pulseGateRef.current.noteQualifying(now);
    }
    if (pulseGateRef.current.isActive(now) && pulseIntervalRef.current === null) {
      pulseIntervalRef.current = window.setInterval(() => {
        const tickNow = Date.now();
        if (!pulseGateRef.current.isActive(tickNow)) {
          if (pulseIntervalRef.current !== null) { window.clearInterval(pulseIntervalRef.current); }
          pulseIntervalRef.current = null;
          setPulseTimeMs(null);
          return;
        }
        setPulseTimeMs(tickNow);
      }, PulseGate.TICK_MS);
    }
  }, [anomalies]);

  useEffect(() => {
    return () => {
      if (pulseIntervalRef.current !== null) { window.clearInterval(pulseIntervalRef.current); }
    };
  }, []);

  const pulsePockets = useMemo(
    () => {
      if (pulseTimeMs === null) { return []; }
      const qualifyingPocketIds = new Set(
        anomalies
          .filter((a) => { return a.severity === 'critical' || a.severity === 'high'; })
          .map((a) => { const result = a.pocketId; return result; })
      );
      const result: Protocol.GeoSegmentMetricsType[] = [];
      for (const pocketId of qualifyingPocketIds) {
        const p = pocketLookup.get(pocketId);
        if (p !== undefined) { result.push(p); }
      }
      return result;
    },
    [pulseTimeMs, anomalies, pocketLookup]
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
  // React always runs a freshly-declared effect once on mount regardless of
  // whether its deps "changed" — that mandatory first run used to
  // unconditionally overwrite a just-restored StageViewCache camera with a
  // hardcoded reframe (e.g. zoom 1.2 in 2D), so a Graph → 2D mode switch
  // (which remounts LeadoMap) always reset the camera. Skipped exactly once,
  // only when this mount actually restored a cached camera; every later
  // real is3D toggle reframes as before.
  useEffect(() => {
    if (restoredCameraOnMountRef.current) {
      restoredCameraOnMountRef.current = false;
      return;
    }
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
  // Geo-plottable partition of displayPockets, memoized independently of
  // selectedPocketId/drilldownMapScope — see baseLayers below for why that
  // separation matters.
  const plottablePockets = useMemo(
    () => { const result = GeoFilter.partition(displayPockets).plottable; return result; },
    [displayPockets]
  );
  // F-PERF-2 + layer-signature memoization: basemap/heatmap/arcs/nodes are
  // memoized on data/palette/visibility only — NOT selectedPocketId,
  // drilldownMapScope, or currentTime/animTimeMs — so selecting a pocket or
  // receiving a drilldown result rebuilds only highlightLayer/
  // drilldownScopeLayerMemo below (each independently memoized on just its
  // own inputs), not this whole group with fresh `pockets`/heatmap/arc data
  // array references that would force deck.gl to re-upload every pocket's
  // GPU attributes on an interaction that never touched the dataset itself.
  const baseLayers = useMemo(
    () => { const result = LeadoLayerFactory.buildBase({
      'associations': associations,
      'countryMesh': WorldCountries.mesh,
      'layerVisibility': layerVisibility,
      'palette': palette,
      'pocketLookup': pocketLookup,
      'pockets': plottablePockets,
      // 2D's basemap comes from MapLibreCanvas's vector tiles, not a deck
      // layer — only the 3D globe needs LeadoLayerFactory's own basemap.
      'renderBasemap': is3D
    }); return result; },
    [associations, is3D, layerVisibility, palette, plottablePockets, pocketLookup]
  );
  const highlightLayer = useMemo(
    () => {
      if (selectedPocketId === null) { return null; }
      const result = LeadoLayerFactory.highlight(plottablePockets, selectedPocketId, palette);
      return result;
    },
    // is3D: a deck.gl Layer instance mounted into one WebGL context (the 2D
    // MapboxOverlay's or the 3D DeckGL's own LayerManager) carries internal
    // GPU state keyed to that context — reusing the identical instance across
    // a mode switch hands a foreign-context object to the new LayerManager,
    // which corrupts rendering (deck.gl assertion failures / blank basemap).
    // Every layer feeding the shared `layers` array below must therefore
    // rebuild a fresh instance whenever is3D flips.
    [plottablePockets, selectedPocketId, palette, is3D]
  );
  const drilldownScopeLayerMemo = useMemo(
    () => {
      if (drilldownMapScope === null || !layerVisibility.drilldownScope) { return null; }
      const result = LeadoLayerFactory.drilldownScopeLayer(drilldownMapScope.points, palette);
      return result;
    },
    [drilldownMapScope, layerVisibility.drilldownScope, palette, is3D]
  );
  // Country click-target (F-geo-select) — invisible but pickable, memoized
  // once (its constant transparent fill never changes) and rendered first
  // (see `layers` below) so pocket nodes — drawn later, on top — still win
  // the pick where a marker overlaps.
  const countryHitAreaLayer = useMemo(
    () => { const result = LeadoLayerFactory.countryHitArea(CountryGeoIndex.selectable); return result; },
    // is3D — see highlightLayer's doc above: a shared Layer instance across
    // the 2D/3D WebGL-context boundary corrupts rendering, so this must
    // rebuild whenever is3D flips instead of living for the component's
    // entire lifetime.
    [is3D]
  );
  // Country selection highlight (F-geo-select) — independently memoized on
  // the shared country filter only, so toggling a country doesn't rebuild
  // baseLayers' heatmap/arc/node data.
  const countrySelectionHighlightLayer = useMemo(
    () => { const result = LeadoLayerFactory.countrySelectionHighlight(CountryGeoIndex.selectable, DrilldownScope.sharedFilter(drilldownScope).country, palette); return result; },
    [drilldownScope, palette, is3D]
  );
  // Dynamic layers (trips, timeline centroids) reflect the per-frame clock,
  // so this Layer construction itself recomputes every render — but the
  // (potentially large) underlying data arrays are pre-shaped once here and
  // memoized on the stable trips/timeline references, so a ~60x/sec
  // animation tick no longer re-walks the full trips/centroids list, only
  // rebuilds the cheap Layer prop object whose accessor closures must
  // capture the new clock value.
  const tripsData = useMemo(
    () => {
      const result = trips.map((t) => {
        return {
          'path': [[t.fromLng, t.fromLat], [t.toLng, t.toLat]] as [number, number][],
          'timestamps': [t.startMs, t.endMs]
        };
      });
      return result;
    },
    [trips]
  );
  const timelineCentroidsData = useMemo(
    () => { const result = timeline === null ? null : LeadoLayerFactory.timelineCentroidsData(timeline.buckets); return result; },
    [timeline]
  );
  const dynamicLayers = LeadoLayerFactory.buildDynamic({
    'animTimeMs': animTimeMs,
    'currentTime': currentTime,
    'palette': palette,
    'timelineData': timelineCentroidsData,
    'timelineRange': timeline?.range ?? null,
    'tripsData': tripsData,
    'tripsVisible': tripsVisible
  });
  // Record-level LOD tier (F-map-lod-1) — a distinct point layer, only present
  // once the worker has returned a viewport response; empty otherwise.
  const recordLayer = useMemo(
    () => {
      if (viewportRecords.length === 0) { return null; }
      const result = LeadoLayerFactory.recordPoints(viewportRecords, palette);
      return result;
    },
    [viewportRecords, palette, is3D]
  );
  // Absolute date-range windowing overlay — a distinct point layer, only
  // present once the drilldown date range is active and the worker has
  // returned a windowed-density response; null otherwise.
  const densityLayer = useMemo(
    () => {
      if (windowedDensities === null) { return null; }
      const result = LeadoLayerFactory.densityNodes(windowedDensities, palette);
      return result;
    },
    [windowedDensities, palette, is3D]
  );
  // Geohash-precision LOD aggregation cells (F-map-geohash-lod) — each level's
  // flat colored badge + count-label pair, only present once its toggle is on
  // and the worker has returned cells for the current viewport; null otherwise.
  const geohashCoarseLayers = useMemo(
    () => {
      if (coarseCells.length === 0) { return null; }
      const result = LeadoLayerFactory.geohashLodCells(coarseCells, 'coarse', palette);
      return result;
    },
    [coarseCells, palette, is3D]
  );
  const geohashFineLayers = useMemo(
    () => {
      if (fineCells.length === 0) { return null; }
      const result = LeadoLayerFactory.geohashLodCells(fineCells, 'fine', palette);
      return result;
    },
    [fineCells, palette, is3D]
  );
  // Gated pulse ring (F-map-pulse) — a distinct overlay layer, only present
  // while PulseGate's setInterval is actively ticking; null (and the interval
  // torn down) otherwise. See the pulse-gate effect above.
  const pulseLayer = useMemo(
    () => {
      if (pulseTimeMs === null || pulsePockets.length === 0) { return null; }
      const result = LeadoLayerFactory.severityPulse(pulsePockets, PulseGate.radiusScale(pulseTimeMs), palette);
      return result;
    },
    [pulseTimeMs, pulsePockets, palette, is3D]
  );
  // Not memoized: dynamicLayers is already a fresh array every render (it
  // must reflect the per-frame clock), so wrapping this concat in its own
  // useMemo would just add bookkeeping cost with no memoization benefit.
  // Additive: recordLayer, densityLayer, pulseLayer, and the geohash-LOD
  // layer pairs each overlay on top of the static/dynamic set whenever
  // present — none ever replaces another. geohashCoarseLayers/
  // geohashFineLayers each contribute a Layer[] (badge + label) rather than a
  // single Layer, so this list mixes single layers and layer arrays before
  // flattening one level to the flat Layer[] deck.gl/MapLibreCanvas expect.
  const overlayLayersRaw: (Layer | Layer[] | null)[] = [recordLayer, densityLayer, pulseLayer, geohashCoarseLayers, geohashFineLayers];
  const overlayLayers = overlayLayersRaw
    .filter((layer): layer is Layer | Layer[] => { return layer !== null; })
    .flat();
  // countryHitAreaLayer sits below baseLayers (pickable but invisible, so
  // pocket-node picks still win where a marker overlaps a country — see its
  // own doc); countrySelectionHighlightLayer sits ABOVE baseLayers instead of
  // alongside it — in 3D, `renderBasemap`'s opaque `basemap-earth-texture`
  // layer (inside baseLayers) would otherwise draw over and fully hide this
  // translucent highlight. Non-pickable, so moving it above the pocket nodes
  // doesn't affect click-picking, only visual stacking.
  const layers = [countryHitAreaLayer, ...baseLayers, countrySelectionHighlightLayer, highlightLayer, drilldownScopeLayerMemo, ...dynamicLayers, ...overlayLayers]
    .filter((layer) => { return layer !== null; });
  // Only the 3D branch renders through deck's own <DeckGL views=...>; 2D
  // renders through MapLibreCanvas instead (see the render below), so this
  // view is only ever constructed for the globe.
  const globeView = useMemo(() => { return new _GlobeView({ 'id': 'globe' }); }, []);
  // Resolved once per mount (monitor DPR essentially never changes mid-session)
  // — caps the globe's render resolution on HiDPI screens (GLOBE_MAX_DEVICE_PIXEL_RATIO's
  // doc above). A standard-DPI display is left untouched (Math.min never raises it).
  const globeDevicePixelRatio = useMemo(
    () => { const result = Math.min(window.devicePixelRatio > 0 ? window.devicePixelRatio : 1, GLOBE_MAX_DEVICE_PIXEL_RATIO); return result; },
    []
  );
  // deck.gl's own GlobeController already clamps zoom to `viewState.minZoom`/
  // `maxZoom` (defaulting to 0/20 when unset) on every direct mouse-wheel/
  // pinch/drag interaction — DeckGlobeController's D-pad buttons clamp
  // separately in JS. Setting these explicitly keeps both interaction paths
  // bounded by the exact same constants instead of two independently-tuned
  // ranges that could drift apart.
  const globeViewState = useMemo(
    () => { const result = { ...viewState, 'maxZoom': DeckGlobeController.ZOOM_MAX, 'minZoom': DeckGlobeController.ZOOM_MIN }; return result; },
    [viewState]
  );

  const handleMapClick = useCallback((info: PickingInfo) => {
    if (isLockedRef.current) { return; }
    const picked = LeadoLayerFactory.pickedPocket(info);
    if (picked !== null) {
      // A LOD group marker (PocketGrouping.group's synthetic `grp:` id) has no
      // matching worker-side pocket — evidence/drilldown/select would just
      // look up an id the worker has never seen. Standard cluster UX: fly the
      // camera into the group's extent instead, which is how its individual
      // pockets surface (LOD's own zoom-driven expansion).
      if (PocketGrouping.isGroupPocketId(picked.pocketId)) {
        dispatchRef.current({ 'lat': picked.lat, 'lng': picked.lng, 'type': 'FLY_TO', 'zoom': GROUP_REVEAL_ZOOM });
        return;
      }
      dispatchRef.current({ 'pocketId': picked.pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
      dispatchRef.current({
        'drilldownConfig': DrilldownScope.configForGrouping(groupByRef.current, drilldownConfigRef.current),
        'queryId': `dd-${Date.now()}`,
        'scope': DrilldownScope.pocket(picked.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [picked.pocketId] } }),
        'type': 'RUN_DRILLDOWN'
      });
      return;
    }
    // Country selection (F-geo-select) — click toggles the clicked country
    // in/out of the drilldown scope's country allow-list so map-click and
    // drilldown selection stay on the same state.
    const countryCode = LeadoLayerFactory.pickedCountryCode(info);
    if (countryCode === null) { return; }
    const next = new Set(DrilldownScope.sharedFilter(drilldownScopeRef.current).country ?? []);
    const wasSelected = next.has(countryCode);
    if (wasSelected) { next.delete(countryCode); } else { next.add(countryCode); }
    const currentFilter = DrilldownScope.filterState(drilldownScopeRef.current);
    const scope = DrilldownScope.fromFilterState({
      ...currentFilter,
      'country': next.size === 0 ? null : next
    });
    dispatchRef.current({
      'drilldownConfig': DrilldownScope.configForGrouping(groupByRef.current, drilldownConfigRef.current),
      'queryId': `dd-country-${countryCode}-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }, []);

  const handleMapReady = useCallback(() => { dispatchRef.current({ 'type': 'MAP_READY' }); }, []);

  const setViewStateFn = useCallback((updater: (prev: ViewStateType) => ViewStateType) => {
    if (isLockedRef.current) { return; }
    setViewState(updater);
  }, []);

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
      // CLEARED — the viewport-records cache keys (pocketId sets) no longer
      // resolve to anything real; drop the cache and the currently-rendered set.
      viewportRecordsCacheRef.current.clear();
      setViewportRecords([]);
      setViewportRecordsInfo(null);
      return;
    }

    const justFinishedLoading = stagePhase === 'ready' && prevPhase !== 'ready';
    const pocketCountDecreased = pocketsMap.size < prevCount;
    if (justFinishedLoading || pocketCountDecreased) {
      StageViewCache.invalidate();
      const ctrl = is3D ? globeController : mapController;
      ctrl.fit();
      // A new ingest batch (or an eviction) can add/remove records inside an
      // already-cached viewport window — drop the cache so the next viewport
      // fetch reflects the current data rather than a stale snapshot.
      viewportRecordsCacheRef.current.clear();
      setViewportRecords([]);
      setViewportRecordsInfo(null);
    }
  }, [stagePhase, pocketsMap.size, is3D, globeController, mapController]);

  return (
    <div style={CONTAINER_STYLE}>
      {is3D ? (
        <DeckGL
          controller={true}
          getCursor={pointerOnHoverCursor}
          layers={layers}
          onClick={handleMapClick}
          onLoad={handleMapReady}
          onViewStateChange={(params) => { if (isLockedRef.current) { return; } setViewState(params.viewState); }}
          useDevicePixels={globeDevicePixelRatio}
          viewState={globeViewState}
          views={globeView}
        />
      ) : (
        <MapLibreCanvas
          layers={layers}
          onClick={handleMapClick}
          onLoad={handleMapReady}
          onViewStateChange={(next) => { if (isLockedRef.current) { return; } setViewState(next); }}
          palette={palette}
          viewState={viewState}
        />
      )}
      <MapLegend disabled={isLocked} />
      <MapStatRail />
      {viewportRecordsInfo !== null && viewportRecordsInfo.returned < viewportRecordsInfo.total && (
        <MapOverlayControl position='left' topPx={RECORD_LOD_CHIP_TOP_PX}>
          <span className='type-hint whitespace-nowrap'>
            {`Showing ${viewportRecordsInfo.returned} of ${viewportRecordsInfo.total} ${Pluralize.word(viewportRecordsInfo.total, 'record')} — zoom in further`}
          </span>
        </MapOverlayControl>
      )}
    </div>
  );
}
