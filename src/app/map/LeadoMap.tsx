import type { GlobeViewState, Layer, MapViewState, PickingInfo } from '@deck.gl/core';

import { _GlobeView, FlyToInterpolator, WebMercatorViewport } from '@deck.gl/core';
import { DeckGL } from '@deck.gl/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';
import type { Protocol } from '../worker/protocol.js';

import { MapRenderContext } from '../../interfaces/MapRenderContext.js';
import { MapViewportGeometry } from '../../interfaces/MapViewportGeometry.js';
import { DeckGlobeController } from '../dpad/DeckGlobeController.js';
import { DeckMapController } from '../dpad/DeckMapController.js';
import { Dpad } from '../dpad/Dpad.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { Pluralize } from '../lib/Pluralize.js';
import { StagePhaseGate } from '../machine/StagePhaseGate.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { StageViewCache } from '../stage/StageViewCache.js';
import { useStageController } from '../stage/useStageController.js';
import { CountryGeoIndex } from './CountryGeoIndex.js';
import { GeoFilter } from './GeoFilter.js';
import { GeohashLodProjector } from './GeohashLodProjector.js';
import { LeadoLayerFactory } from './LeadoLayerFactory.js';
import { MapLegend } from './MapLegend.js';
import { MapLibreCanvas } from './MapLibreCanvas.js';
import { MapOverlayControl } from './MapOverlayControl.js';
import { MapStatRail } from './MapStatRail.js';
import { PocketGrouping } from './PocketGrouping.js';
import { PocketLayerSelection } from './PocketLayerSelection.js';
import { PulseGate } from './PulseGate.js';
import { RecordLodGate } from './RecordLodGate.js';
import { usePlaybackController } from './usePlaybackController.js';
import { WorldCountries } from './worldCountries.js';

// ── Record-level LOD tier (F-map-lod-1) ──────────────────────────────────────
// Pockets are aggregates (see PocketGrouping's module doc for the zoom→LOD
// grouping table below native precision-3). Below native pockets there is one
// further tier: the map fetches and renders individual records once
// RecordLodGate enters its zoom band. Debounced so fast zoom/pan movement does
// not fire a request per frame; results are cached by render context and
// drilldown scope.
const RECORD_LOD_DEBOUNCE_MS = 400;
const VIEWPORT_RECORD_CACHE_MAX = 32;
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
// Stacked below the top chrome row using the shared "12 + 36 + 8 = 56"
// vertical rhythm MapOverlayControl documents.
const RECORD_LOD_CHIP_TOP_PX = 56;

type RecordCacheStatsType = {
  readonly 'hits': number;
  readonly 'misses': number;
  readonly 'requests': number;
  readonly 'size': number;
  readonly 'trims': number;
};

type MapFrameDiagnosticType = {
  readonly 'averageMs': number;
  readonly 'maxMs': number;
  readonly 'mode': '2d' | '3d' | 'unknown';
  readonly 'overBudgetCount': number;
  readonly 'p95Ms': number;
  readonly 'samples': number;
  readonly 'seq': number;
  readonly 'timedOut': boolean;
};

const MAP_FRAME_DIAGNOSTIC_SAMPLE_COUNT = 30;
const MAP_FRAME_DIAGNOSTIC_MAX_DURATION_MS = 5_000;
const MAP_FRAME_DIAGNOSTIC_BUDGET_MS = 50;
const MAP_FRAME_DIAGNOSTIC_EVENT = 'leadography:map-frame-diagnostic';
const EMPTY_FRAME_DIAGNOSTIC: MapFrameDiagnosticType = {
  'averageMs': 0,
  'maxMs': 0,
  'mode': 'unknown',
  'overBudgetCount': 0,
  'p95Ms': 0,
  'samples': 0,
  'seq': 0,
  'timedOut': false
};

class MapPerfDiagnostics {
  static enabled(): boolean {
    const state = window as typeof window & { readonly '__leadographyMapPerfDiagnosticsEnabled'?: boolean };
    return state.__leadographyMapPerfDiagnosticsEnabled === true ||
      new URLSearchParams(window.location.search).get('mapPerfDiagnostics') === '1';
  }
}

function summarizeMapFrameDeltas(
  mode: '2d' | '3d',
  seq: number,
  deltas: readonly number[],
  timedOut: boolean
): MapFrameDiagnosticType {
  const sorted = [...deltas].sort((left, right) => { return left - right; });
  const p95Index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
  const average = deltas.reduce((sum, value) => { return sum + value; }, 0) / Math.max(1, deltas.length);
  const max = sorted[sorted.length - 1] ?? 0;
  const p95 = sorted[p95Index] ?? 0;
  return {
    'averageMs': Math.round(average),
    'maxMs': Math.round(max),
    'mode': mode,
    'overBudgetCount': deltas.filter((value) => { return value > MAP_FRAME_DIAGNOSTIC_BUDGET_MS; }).length,
    'p95Ms': Math.round(p95),
    'samples': deltas.length,
    'seq': seq,
    'timedOut': timedOut
  };
}

function geohashPrecisionsFor(coarse: boolean, fine: boolean): number[] {
  if (coarse && fine) { return [2, 4]; }
  if (coarse) { return [2]; }
  if (fine) { return [4]; }
  return [];
}

function recordLodStateFor(recordLodEnabled: boolean, projectionReady: boolean, recordCount: number): 'entering' | 'hidden' | 'visible' {
  if (!recordLodEnabled) { return 'hidden'; }
  return projectionReady && recordCount > 0 ? 'visible' : 'entering';
}

function trimMapCache<T>(cache: Map<string, T>, maxEntries: number): number {
  let removed = 0;
  while (cache.size > maxEntries) {
    const oldest = cache.keys().next();
    if (oldest.done === true) { break; }
    cache.delete(oldest.value);
    removed += 1;
  }
  return removed;
}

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
    'anomalies': anomalies, cameraTarget, datasetGeneration, drilldownConfig, drilldownMapScope, drilldownScope, geohashLod, groupBy, layerVisibility, mapMode, mapReady, 'palette': paletteArtifact,
    persistenceStatus, 'pockets': pocketsMap, recordCount, selectedPocketId, 'stagePhase': stagePhase,
    timeline, trips, tripsVisible
  } = useAppSelector(
    (s) => {return {
      'anomalies': s.anomalies,
      'cameraTarget': s.cameraTarget,
      'datasetGeneration': s.datasetGeneration,
      'drilldownConfig': s.drilldownConfig,
      'drilldownMapScope': s.drilldownMapScope,
      'drilldownScope': s.drilldownScope,
      'geohashLod': s.geohashLod,
      'groupBy': s.groupBy,
      'layerVisibility': s.layerVisibility,
      'mapMode': s.mapMode,
      'mapReady': s.mapReady,
      'palette': s.palette,
      'persistenceStatus': s.persistenceStatus,
      'pockets': s.pockets,
      'recordCount': s.recordCount,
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
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<{ 'height': number; 'width': number } | null>(null);
  useLayoutEffect(() => {
    const element = stageRef.current;
    if (element === null) {
      return undefined;
    }

    const measure = (): void => {
      const rect = element.getBoundingClientRect();
      setStageSize({
        'height': Math.max(0, Math.floor(rect.height)),
        'width': Math.max(0, Math.floor(rect.width))
      });
    };

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(element);
    return () => {
      resizeObserver.disconnect();
    };
  }, []);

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
  const { animTimeMs } = usePlaybackController();
  const is3D = mapMode === '3d';
  const precisionRef = useRef<number | null>(null);
  const precision = PocketGrouping.precisionForZoom(viewState.zoom, precisionRef.current);
  precisionRef.current = precision;
  const recordLodEnabledRef = useRef(false);
  const recordLodEnabled = RecordLodGate.enabledForZoom(viewState.zoom, recordLodEnabledRef.current);
  recordLodEnabledRef.current = recordLodEnabled;
  const viewportGeometry = useMemo(
    () => {
      if (stageSize === null) {
        return null;
      }
      return MapViewportGeometry.fromViewState({
        'height': stageSize.height,
        'latitude': viewState.latitude,
        'longitude': viewState.longitude,
        'mode': is3D ? '3d' : '2d',
        'width': stageSize.width,
        'zoom': viewState.zoom
      });
    },
    [is3D, stageSize, viewState.latitude, viewState.longitude, viewState.zoom]
  );
  const renderContext = useMemo(
    () => {
      if (viewportGeometry === null) {
        return null;
      }
      const scopedDrilldown = drilldownScope ?? DrilldownScope.all();
      return MapRenderContext.create({
        'datasetGeneration': datasetGeneration,
        'dateWindow': activeDateWindow,
        'filterKey': DrilldownScope.signature(scopedDrilldown),
        'lod': {
          'geohashPrecisions': geohashPrecisionsFor(geohashLod.coarse, geohashLod.fine),
          'markerPrecision': precision,
          'recordEligible': StagePhaseGate.isProjectionReady(stagePhase) && recordLodEnabled && recordCount > 0,
          'recordState': recordLodStateFor(recordLodEnabled, StagePhaseGate.isProjectionReady(stagePhase), recordCount)
        },
        'mapMode': is3D ? '3d' : '2d',
        'recordCount': recordCount,
        'stagePhase': stagePhase,
        'viewport': viewportGeometry
      });
    },
    [activeDateWindow, datasetGeneration, drilldownScope, geohashLod.coarse, geohashLod.fine, is3D, mapMode, precision, recordCount, recordLodEnabled, stagePhase, viewportGeometry]
  );
  const allPockets = useMemo(
    () => { const result = Array.from(pocketsMap.values()); return result; },
    [pocketsMap]
  );
  const scopePockets = useMemo(
    () => { const result = PocketLayerSelection.apply(allPockets, drilldownScope); return result; },
    [allPockets, drilldownScope]
  );
  const visiblePockets = useMemo(
    () => {
      if (viewportGeometry === null) {
        return [];
      }
      const { plottable } = GeoFilter.partition(scopePockets);
      const result = [...new Set(
        plottable
          .filter((p) => {
            return p.lat >= viewportGeometry.latMin &&
              p.lat <= viewportGeometry.latMax &&
              viewportGeometry.lngIntervals.some((interval) => {
                return p.lng >= interval.minLng && p.lng <= interval.maxLng;
              });
          })
      )].sort((left, right) => { const result = left.pocketId.localeCompare(right.pocketId);
        return result; });
      return result;
    },
    [scopePockets, viewportGeometry]
  );
  const visiblePocketIds = useMemo(
    () => {
      const result = visiblePockets.map((pocket) => { const result = pocket.pocketId;
        return result; });
      return result;
    },
    [visiblePockets]
  );
  const recordScope = useMemo(
    () => { const result = drilldownScope ?? DrilldownScope.all(); return result; },
    [drilldownScope]
  );
  const recordScopeKey = useMemo(
    () => { const result = DrilldownScope.signature(recordScope); return result; },
    [recordScope]
  );
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, RECORD_LOD_DEBOUNCE_MS, renderContext, visiblePocketIds);
  const pockets = useMemo(
    () => {
      if (windowedCells.cellIds === null) {
        return scopePockets;
      }
      const result = scopePockets.filter((pocket) => { return windowedCells.cellIds?.has(pocket.geohashCell) ?? true; });
      return result;
    },
    [scopePockets, windowedCells.cellIds]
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
  const querySeqRef = useRef(0);

  // Campaign-association arcs (F-map-lod-2) — fetched from the worker's
  // cross-upload spend/click accumulator, not derived client-side. Refetched
  // whenever the stage reaches 'ready' (a full ingest cycle has just landed)
  // and cleared on CLEARED (stagePhase 'idle').
  const [associations, setAssociations] = useState<Protocol.ArcAssociationType[]>([]);
  const [associationSummary, setAssociationSummary] = useState<Protocol.ArcAssociationSummaryType | null>(null);
  useEffect(() => {
    if (stagePhase === 'idle') {
      setAssociations([]);
      setAssociationSummary(null);
      return undefined;
    }
    if (stagePhase !== 'ready' || renderContext === null) {
      setAssociations([]);
      setAssociationSummary(null);
      return undefined;
    }
    let cancelled = false;
    const requestContext = MapRenderContext.queryContextOf(renderContext, querySeqRef.current + 1);
    querySeqRef.current = requestContext.requestSeq;
    queryClientRef.current.arcAssociations({ 'context': requestContext })
      .then((result) => {
        if (!cancelled && MapRenderContext.sameQueryContext(requestContext, result.context)) {
          setAssociations(result.associations);
          setAssociationSummary(result.summary);
        }
      })
      .catch(() => { /* leave the last-known associations in place on error */ });
    return () => { cancelled = true; };
  }, [renderContext, stagePhase]);

  // Record-level LOD tier (F-map-lod-1) — individual record points for the
  // pockets visible in the viewport once RecordLodGate enters its zoom band.
  const [viewportRecords, setViewportRecords] = useState<Protocol.RecordPointType[]>([]);
  const [viewportRecordsInfo, setViewportRecordsInfo] = useState<{ 'returned': number; 'total': number } | null>(null);
  const viewportRecordsCacheRef = useRef<Map<string, { 'points': Protocol.RecordPointType[]; 'returned': number; 'total': number }>>(new Map());
  const [recordCacheStats, setRecordCacheStats] = useState<RecordCacheStatsType>({
    'hits': 0,
    'misses': 0,
    'requests': 0,
    'size': 0,
    'trims': 0
  });

  useEffect(() => {
    if (!recordLodEnabled || renderContext === null || viewportGeometry === null) {
      setViewportRecords([]);
      setViewportRecordsInfo(null);
      return undefined;
    }
    setViewportRecords([]);
    setViewportRecordsInfo(null);
    let cancelled = false;
    const timer = setTimeout(() => {
      const requestContext = MapRenderContext.queryContextOf(renderContext, querySeqRef.current + 1);
      querySeqRef.current = requestContext.requestSeq;
      if (visiblePocketIds.length === 0) {
        if (cancelled) { return; }
        setViewportRecords([]);
        setViewportRecordsInfo(null);
        return;
      }
      const viewportPocketScope: Protocol.DrilldownPocketSetScopeType = {
        'country': null,
        'device': null,
        'geo': null,
        'kind': 'pockets',
        'pocketIds': [...visiblePocketIds],
        'projection': null,
        'source': null,
        'tier': null
      };

      const cacheKey = [
        requestContext.datasetGeneration,
        requestContext.dateWindowKey,
        requestContext.filterKey,
        requestContext.viewportKey,
        recordScopeKey
      ].join('|');
      const cached = viewportRecordsCacheRef.current.get(cacheKey);
      if (cached !== undefined) {
        setRecordCacheStats((prev) => {
          return { ...prev, 'hits': prev.hits + 1, 'size': viewportRecordsCacheRef.current.size };
        });
        setViewportRecords(cached.points);
        setViewportRecordsInfo({ 'returned': cached.returned, 'total': cached.total });
        return;
      }

      setRecordCacheStats((prev) => {
        return { ...prev, 'misses': prev.misses + 1, 'requests': prev.requests + 1, 'size': viewportRecordsCacheRef.current.size };
      });
      queryClientRef.current.viewportRecords({
        'context': requestContext,
        'dateWindow': activeDateWindow,
        'scope': viewportPocketScope,
        'viewport': viewportGeometry
      })
        .then((result) => {
          if (cancelled || !MapRenderContext.sameQueryContext(requestContext, result.context)) { return; }
          viewportRecordsCacheRef.current.set(cacheKey, { 'points': result.points, 'returned': result.returned, 'total': result.total });
          const trims = trimMapCache(viewportRecordsCacheRef.current, VIEWPORT_RECORD_CACHE_MAX);
          setRecordCacheStats((prev) => {
            return { ...prev, 'size': viewportRecordsCacheRef.current.size, 'trims': prev.trims + trims };
          });
          setViewportRecords(result.points);
          setViewportRecordsInfo({ 'returned': result.returned, 'total': result.total });
        })
        .catch(() => {
          setViewportRecords([]);
          setViewportRecordsInfo(null);
        });
    }, RECORD_LOD_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeDateWindow, recordLodEnabled, recordScopeKey, renderContext, viewportGeometry, visiblePocketIds]);

  const geohashLodReady = viewportGeometry !== null && StagePhaseGate.isProjectionReady(stagePhase);
  const coarseCells = useMemo(
    () => {
      if (!geohashLod.coarse || !geohashLodReady || viewportGeometry === null) { return []; }
      const result = GeohashLodProjector.fromVisiblePockets(visiblePockets, 2, viewportGeometry);
      return result;
    },
    [geohashLod.coarse, geohashLodReady, viewportGeometry, visiblePockets]
  );
  const fineCells = useMemo(
    () => {
      if (!geohashLod.fine || !geohashLodReady || viewportGeometry === null) { return []; }
      const result = GeohashLodProjector.fromVisiblePockets(visiblePockets, 4, viewportGeometry);
      return result;
    },
    [geohashLod.fine, geohashLodReady, viewportGeometry, visiblePockets]
  );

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
        'transitionDuration': target.transitionDurationMs ?? 1500,
        'transitionInterpolator': new FlyToInterpolator(),
        'zoom': target.zoom
      };
    });
  }, [cameraTarget, mapReady]);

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
  const pickTarget = useMemo(
    () => {
      if (is3D || stageSize === null) {
        return null;
      }
      const pocket = plottablePockets.find((candidate) => { return !PocketGrouping.isGroupPocketId(candidate.pocketId); });
      if (pocket === undefined) {
        return null;
      }
      const viewport = new WebMercatorViewport({
        'height': stageSize.height === 0 ? 1 : stageSize.height,
        'latitude': viewState.latitude,
        'longitude': viewState.longitude,
        'width': stageSize.width === 0 ? 1 : stageSize.width,
        'zoom': viewState.zoom
      });
      const projected = viewport.project([pocket.lng, pocket.lat]);
      const x = projected[0];
      const y = projected[1];
      if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > stageSize.width || y > stageSize.height) {
        return null;
      }
      return { 'id': pocket.pocketId, 'x': Math.round(x), 'y': Math.round(y) };
    },
    [is3D, plottablePockets, stageSize, viewState.latitude, viewState.longitude, viewState.zoom]
  );
  const heatmapPockets = useMemo(
    () => { const result = GeoFilter.partition(pockets).plottable; return result; },
    [pockets]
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
      'heatmapPockets': heatmapPockets,
      'layerVisibility': layerVisibility,
      'palette': palette,
      'pocketLookup': pocketLookup,
      'pockets': plottablePockets,
      // 2D's basemap comes from MapLibreCanvas's vector tiles, not a deck
      // layer — only the 3D globe needs LeadoLayerFactory's own basemap.
      'renderBasemap': is3D
    }); return result; },
    [associations, heatmapPockets, is3D, layerVisibility, palette, plottablePockets, pocketLookup]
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
    'currentTime': animTimeMs,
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
      if (windowedCells.densities === null) { return null; }
      const result = LeadoLayerFactory.densityNodes([...windowedCells.densities], palette);
      return result;
    },
    [windowedCells.densities, palette, is3D]
  );
  // Geohash-precision LOD aggregation cells (F-map-geohash-lod) — the factory
  // returns fills before labels across enabled levels, so count labels keep the
  // final text slot above all geohash badge fills.
  const geohashLodLayers = useMemo(
    () => { const result = LeadoLayerFactory.geohashLodOverlayLayers(coarseCells, fineCells, palette); return result; },
    [coarseCells, fineCells, palette, is3D]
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
  // Additive: recordLayer, densityLayer, geohash LOD, and pulseLayer each
  // overlay on top of the static/dynamic set whenever present — none ever
  // replaces another.
  const overlayLayersRaw: (Layer | Layer[] | null)[] = [recordLayer, densityLayer, geohashLodLayers, pulseLayer];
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
  const layerIdSignature = useMemo(
    () => {
      const result = layers.map((layer) => { const result = layer.id;
        return result; }).join(' ');
      return result;
    },
    [layers]
  );
  const previousLayerIdSignatureRef = useRef<string | null>(null);
  const [layerSignatureChangeCount, setLayerSignatureChangeCount] = useState(0);
  useEffect(() => {
    if (previousLayerIdSignatureRef.current === null) {
      previousLayerIdSignatureRef.current = layerIdSignature;
      return;
    }
    if (previousLayerIdSignatureRef.current === layerIdSignature) {
      return;
    }
    previousLayerIdSignatureRef.current = layerIdSignature;
    setLayerSignatureChangeCount((count) => { return count + 1; });
  }, [layerIdSignature]);
  const frameDiagnosticEnabledRef = useRef(MapPerfDiagnostics.enabled());
  const frameDiagnosticSeqRef = useRef(0);
  const [frameDiagnosticRequestSeq, setFrameDiagnosticRequestSeq] = useState(0);
  const [frameDiagnostic, setFrameDiagnostic] = useState<MapFrameDiagnosticType>(EMPTY_FRAME_DIAGNOSTIC);
  useEffect(() => {
    if (!frameDiagnosticEnabledRef.current) {
      return undefined;
    }
    const requestFrameDiagnostic = (): void => {
      setFrameDiagnosticRequestSeq((seq) => { return seq + 1; });
    };
    window.addEventListener(MAP_FRAME_DIAGNOSTIC_EVENT, requestFrameDiagnostic);
    return () => {
      window.removeEventListener(MAP_FRAME_DIAGNOSTIC_EVENT, requestFrameDiagnostic);
    };
  }, []);
  useEffect(() => {
    if (!frameDiagnosticEnabledRef.current || stagePhase !== 'ready') {
      setFrameDiagnostic(EMPTY_FRAME_DIAGNOSTIC);
      return undefined;
    }
    let cancelled = false;
    const seq = frameDiagnosticSeqRef.current + 1;
    frameDiagnosticSeqRef.current = seq;
    const mode = is3D ? '3d' : '2d';
    const deltas: number[] = [];
    let previous = performance.now();
    const startedAt = previous;
    const tick = (now: number): void => {
      if (cancelled) { return; }
      deltas.push(now - previous);
      previous = now;
      if (deltas.length >= MAP_FRAME_DIAGNOSTIC_SAMPLE_COUNT || now - startedAt >= MAP_FRAME_DIAGNOSTIC_MAX_DURATION_MS) {
        setFrameDiagnostic(summarizeMapFrameDeltas(
          mode,
          seq,
          deltas,
          deltas.length < MAP_FRAME_DIAGNOSTIC_SAMPLE_COUNT
        ));
        return;
      }
      window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
    return () => { cancelled = true; };
  }, [frameDiagnosticRequestSeq, is3D, layerIdSignature, stagePhase]);
  const viewportLngIntervalsDiagnostic = useMemo(
    () => {
      if (viewportGeometry === null) {
        return '';
      }
      const result = viewportGeometry.lngIntervals
        .map((interval) => { const result = `${interval.minLng.toFixed(6)}:${interval.maxLng.toFixed(6)}`;
          return result; })
        .join(',');
      return result;
    },
    [viewportGeometry]
  );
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
  const stageSizeRef = useRef(stageSize);
  stageSizeRef.current = stageSize;

  const mapController = useMemo(
    () => {return new DeckMapController(
      setViewStateFn,
      () => { const result = pocketsRef.current; return result; },
      () => { return stageSizeRef.current ?? { 'height': 600, 'width': 800 }; }
    );},
    [setViewStateFn]
  );

  const globeController = useMemo(
    () => {return new DeckGlobeController(
      setViewStateFn,
      () => { const result = pocketsRef.current; return result; },
      () => { return stageSizeRef.current ?? { 'height': 600, 'width': 800 }; }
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

  // Invalidate the cached camera and viewport records whenever the dataset
  // generation changes or the FSM returns to idle. The camera refit only runs
  // once the stage is ready to show the current data.
  const prevStagePhaseRef = useRef(stagePhase);
  const prevDatasetGenerationRef = useRef(datasetGeneration);
  useEffect(() => {
    const prevPhase = prevStagePhaseRef.current;
    const prevGeneration = prevDatasetGenerationRef.current;
    prevStagePhaseRef.current = stagePhase;
    prevDatasetGenerationRef.current = datasetGeneration;

    if (stagePhase === 'idle' && prevPhase !== 'idle') {
      StageViewCache.invalidate();
      setViewState(INITIAL_VIEW_STATE);
      viewportRecordsCacheRef.current.clear();
      setRecordCacheStats((prev) => {
        return { ...prev, 'size': 0 };
      });
      setViewportRecords([]);
      setViewportRecordsInfo(null);
      return;
    }

    if (datasetGeneration !== prevGeneration) {
      StageViewCache.invalidate();
      viewportRecordsCacheRef.current.clear();
      setRecordCacheStats((prev) => {
        return { ...prev, 'size': 0 };
      });
      setViewportRecords([]);
      setViewportRecordsInfo(null);
    }

    const justFinishedLoading = stagePhase === 'ready' && prevPhase !== 'ready';
    if (justFinishedLoading) {
      StageViewCache.invalidate();
      const ctrl = is3D ? globeController : mapController;
      ctrl.fit();
    }
  }, [datasetGeneration, stagePhase, is3D, globeController, mapController]);

  return (
    <div
      data-map-drilldown-point-count={drilldownMapScope?.points.length ?? 0}
      data-map-geohash-coarse-cell-count={coarseCells.length}
      data-map-geohash-coarse-enabled={String(geohashLod.coarse)}
      data-map-geohash-fine-cell-count={fineCells.length}
      data-map-geohash-fine-enabled={String(geohashLod.fine)}
      data-map-frame-average-ms={frameDiagnostic.averageMs}
      data-map-frame-max-ms={frameDiagnostic.maxMs}
      data-map-frame-mode={frameDiagnostic.mode}
      data-map-frame-over-budget-count={frameDiagnostic.overBudgetCount}
      data-map-frame-p95-ms={frameDiagnostic.p95Ms}
      data-map-frame-samples={frameDiagnostic.samples}
      data-map-frame-seq={frameDiagnostic.seq}
      data-map-frame-timed-out={String(frameDiagnostic.timedOut)}
      data-map-heatmap-enabled={String(layerVisibility.heatmap)}
      data-map-layer-signature-change-count={layerSignatureChangeCount}
      data-map-layer-ids={layerIdSignature}
      data-map-mode={is3D ? '3d' : '2d'}
      data-map-pick-target-id={pickTarget?.id ?? ''}
      data-map-pick-target-x={pickTarget?.x ?? ''}
      data-map-pick-target-y={pickTarget?.y ?? ''}
      data-map-persistence-saved-at={persistenceStatus.savedAt ?? ''}
      data-map-persistence-state-version={persistenceStatus.stateVersion ?? ''}
      data-map-persistence-status={persistenceStatus.status}
      data-map-pocket-count={pocketsMap.size}
      data-map-record-cache-hit-count={recordCacheStats.hits}
      data-map-record-cache-max={VIEWPORT_RECORD_CACHE_MAX}
      data-map-record-cache-miss-count={recordCacheStats.misses}
      data-map-record-cache-request-count={recordCacheStats.requests}
      data-map-record-cache-size={recordCacheStats.size}
      data-map-record-cache-trim-count={recordCacheStats.trims}
      data-map-record-lod-enabled={String(recordLodEnabled)}
      data-map-selected-pocket-id={selectedPocketId ?? ''}
      data-map-stage-phase={stagePhase}
      data-map-surface='leadography-map'
      data-map-viewport-center-lng={viewportGeometry?.normalizedCenterLng.toFixed(6) ?? ''}
      data-map-viewport-lng-interval-count={viewportGeometry?.lngIntervals.length ?? 0}
      data-map-viewport-lng-intervals={viewportLngIntervalsDiagnostic}
      data-map-visible-pocket-count={visiblePocketIds.length}
      data-map-zoom={viewState.zoom.toFixed(6)}
      ref={stageRef}
      style={CONTAINER_STYLE}
    >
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
      <MapStatRail />
      {isLocked ? null : <Dpad legendControl={<MapLegend arcSummary={associationSummary} disabled={isLocked} embedded={true} />} />}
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
