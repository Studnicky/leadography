/**
 * MapLibreCanvas — the 2D basemap, rendered the way worldmonitor.app renders
 * theirs: a real MapLibre vector-tile map for land/water/boundary shapes,
 * with deck.gl's `MapboxOverlay` layering the app's data layers (heatmap,
 * nodes, arcs, trips, highlight, drilldown scope) on top. Fixes F-U-10 —
 * the hand-rendered deck.gl basemap filled unsplit antimeridian-crossing
 * country rings (Russia, Fiji, Antarctica) as one bowtie polygon spanning
 * the full map width; real vector tiles are already cut at the antimeridian.
 *
 * Style: OpenFreeMap's `positron` — keyless, so this needs no API key/token
 * and works from a GitHub Pages static deploy. It requires network access to
 * fetch tiles; there is no offline vector-tile bundle here (see module doc
 * on `LeadoLayerFactory.basemap` for the 3D `_GlobeView`'s no-network
 * fallback, which this mode could reuse as a line-mesh underlay if an
 * offline basemap is ever needed for 2D too).
 *
 * @module
 */

import 'maplibre-gl/dist/maplibre-gl.css';

import type { Layer, MapViewState, PickingInfo } from '@deck.gl/core';

import { MapboxOverlay } from '@deck.gl/mapbox';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import type { PaletteArtifactType } from '../theme/paletteTypes.js';

import { BasemapStyleTheme } from './BasemapStyleTheme.js';
import { PoleWrap } from './PoleWrap.js';

const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const CAMERA_EPSILON = 1e-6;

// `background: var(--map-land)` is the land color now — the MapLibre
// `background` layer itself is transparent (`BasemapStyleTheme.paintBackground`)
// so this container's own CSS background shows through underneath the canvas.
const CONTAINER_STYLE: React.CSSProperties = { 'background': 'var(--map-land)', 'height': '100%', 'width': '100%' };

type CameraType = { 'bearing': number; 'latitude': number; 'longitude': number; 'pitch': number; 'zoom': number };

function cameraOf(viewState: MapViewState): CameraType {
  return {
    'bearing': viewState.bearing ?? 0,
    'latitude': viewState.latitude,
    'longitude': viewState.longitude,
    'pitch': viewState.pitch ?? 0,
    'zoom': viewState.zoom
  };
}

// deck's `transitionDuration` also accepts `'auto'` (FlyToInterpolator computes
// it from travel distance) — MapLibre's `easeTo`/`jumpTo` `duration` takes only
// a plain number, so `'auto'` falls back to a fixed mid-range duration rather
// than deck's distance-based one.
const AUTO_TRANSITION_DURATION_MS = 600;

function transitionDurationMs(transitionDuration: number | 'auto' | undefined): number {
  return typeof transitionDuration === 'number' ? transitionDuration : AUTO_TRANSITION_DURATION_MS;
}

function cameraDiffers(a: CameraType, b: CameraType): boolean {
  return Math.abs(a.longitude - b.longitude) > CAMERA_EPSILON ||
    Math.abs(a.latitude - b.latitude) > CAMERA_EPSILON ||
    Math.abs(a.zoom - b.zoom) > CAMERA_EPSILON ||
    Math.abs(a.bearing - b.bearing) > CAMERA_EPSILON ||
    Math.abs(a.pitch - b.pitch) > CAMERA_EPSILON;
}

// Applying the theme once on 'load' demonstrably misses on some mount paths
// (style-load ordering / a momentarily-null palette artifact), leaving the
// stock OpenFreeMap light style visible under a dark-themed app. Calling
// this from every 'load'/'styledata'/'idle' event instead — each idempotent,
// each guarded so it only repaints when the palette actually changed since
// the last successful apply — makes every mount path converge on the
// correct theme regardless of which event first observes a loaded style.
function themeMapIfNeeded(
  map: maplibregl.Map,
  themedPaletteRef: { 'current': PaletteArtifactType['rgba'] | null | undefined },
  palette: PaletteArtifactType['rgba'] | null
): void {
  if (map.isStyleLoaded() !== true || themedPaletteRef.current === palette) { return; }
  BasemapStyleTheme.applyToMap(map, palette);
  themedPaletteRef.current = palette;
}

// deck's default getCursor ignores hover state entirely (only
// 'grab'/'grabbing'), so no pickable marker — pocket or LOD group — ever
// showed a pointer cursor. isHovering is true over any pickable object, so
// this covers both without distinguishing group markers.
function pointerOnHoverCursor({ isDragging, isHovering }: { 'isDragging': boolean; 'isHovering': boolean }): string {
  if (isDragging) { return 'grabbing'; }
  return isHovering ? 'pointer' : 'grab';
}

// MapLibre's `attributionControl: { compact: true }` doesn't add the
// compact/expanded classes at construction — `_updateAttributions` bails out
// synchronously (`if (!this._map.style) return`) since the style hasn't
// loaded yet, so there's nothing to collapse until the style's sources
// resolve and `_updateAttributions` runs for real off a later 'styledata' /
// 'sourcedata' event, which is what actually adds the expanded
// "OpenFreeMap © OpenMapTiles" text. Collapsing on 'load'/'styledata'/'idle'
// (mirroring themeMapIfNeeded's own retry pattern below) catches it the
// first time it appears; the `collapsedRef` guard makes this a one-time
// action so a user's later manual click on the info icon to re-expand it
// is never fought by a subsequent event re-collapsing it.
function collapseCompactAttribution(map: maplibregl.Map, collapsedRef: { 'current': boolean }): void {
  if (collapsedRef.current) { return; }
  const attrib = map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show');
  if (attrib === null) { return; }
  attrib.classList.remove('maplibregl-compact-show');
  collapsedRef.current = true;
}

// TripsToggle's MapOverlayControl claims the same bottom-right corner
// MapLibre's attribution control defaults to — even collapsed to its 24px
// icon form, the two still overlap since both hug the corner independently.
// 12 (the pill's own bottom offset) + 36 (CONTROL_HEIGHT_PX) + 8 (a small
// gap) matches the same stacking math MapOverlayControl.tsx already uses for
// stacking a second control above the first in one corner.
const TRIPS_TOGGLE_CLEARANCE_PX = 56;

class AttributionOfTripsToggle {
  static clear(map: maplibregl.Map): void {
    const attrib = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
    if (attrib === null) { return; }
    attrib.style.marginBottom = `${TRIPS_TOGGLE_CLEARANCE_PX}px`;
  }
}

export function MapLibreCanvas(props: {
  'layers': Layer[];
  'onClick': (info: PickingInfo) => void;
  'onLoad': () => void;
  'onViewStateChange': (next: MapViewState) => void;
  'palette': PaletteArtifactType['rgba'] | null;
  'viewState': MapViewState;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const styleLoadedRef = useRef(false);
  // Which palette reference the basemap was last successfully themed
  // against — `undefined` means "never themed yet" (distinct from `null`,
  // a valid "no palette resolved yet" state). See themeMapIfNeeded above.
  const themedPaletteRef = useRef<PaletteArtifactType['rgba'] | null | undefined>(undefined);
  // Guards collapseCompactAttribution so it acts at most once — see that
  // function's doc comment for why a one-time collapse (not a repeat-safe
  // retry like themedPaletteRef) is the correct guard here.
  const attributionCollapsedRef = useRef(false);
  // The camera MapLibre currently shows — set both when we push a camera in
  // (the outbound sync effect) and when the map reports one out (the 'move'
  // handler) — so the outbound effect can tell "the parent's viewState
  // changed because the map just moved" from "the parent wants to move the
  // map" and only call easeTo for the latter, avoiding a feedback loop.
  const lastCameraRef = useRef<CameraType | null>(null);
  // Guards the pole-flip (vertical infinite scroll, see PoleWrap's module
  // doc) so a single crossing only flips once, not once per 'move' event
  // while the camera lingers pinned at the ceiling/floor.
  const poleFlippedRef = useRef(false);

  const propsRef = useRef(props);
  propsRef.current = props;

  // Mount once: create the MapLibre map + deck overlay. Camera starts from
  // whatever `viewState` the parent already holds (LeadoMap restores it from
  // `StageViewCache` on mount, or from a D-pad/fly-to/reframe action), so
  // switching 2D → 3D → 2D or Map → Graph → Map picks the camera back up
  // instead of resetting.
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) { return undefined; }

    const initialCamera = cameraOf(propsRef.current.viewState);
    const map = new maplibregl.Map({
      'attributionControl': { 'compact': true },
      'center': [initialCamera.longitude, initialCamera.latitude],
      'container': container,
      // Horizontal infinite scroll: MapLibre repeats the world map at low
      // zoom so panning east/west never runs out of map — explicit here
      // (matches the library default) so it reads as the deliberate
      // horizontal half of "infinite scroll" alongside the vertical
      // pole-wrap handled in the 'move' listener below.
      'renderWorldCopies': true,
      'style': BASEMAP_STYLE_URL,
      'zoom': initialCamera.zoom
    });
    AttributionOfTripsToggle.clear(map);
    // 2D parity with DeckMapController.capabilities.rotate = false — the
    // flat map stays north-up; only the globe (3D) rotates.
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    mapRef.current = map;
    lastCameraRef.current = initialCamera;

    const overlay = new MapboxOverlay({
      'getCursor': pointerOnHoverCursor,
      'interleaved': false,
      'layers': propsRef.current.layers,
      'onClick': (info: PickingInfo) => { propsRef.current.onClick(info); }
    });
    overlayRef.current = overlay;
    map.addControl(overlay);

    map.on('load', () => {
      styleLoadedRef.current = true;
      themeMapIfNeeded(map, themedPaletteRef, propsRef.current.palette);
      collapseCompactAttribution(map, attributionCollapsedRef);
      propsRef.current.onLoad();
    });
    // 'load' alone demonstrably misses on some mount paths — 'styledata'
    // (fires on every style mutation, including the initial parse) and 'idle'
    // (fires once rendering has caught up) give this two more, later chances
    // to converge; themeMapIfNeeded's own guard makes every extra call a
    // cheap no-op once the current palette is already applied. Same rationale
    // for collapseCompactAttribution: the attribution control's compact
    // classes are added lazily, off whichever of these events first observes
    // resolved tile-source attributions.
    map.on('styledata', () => {
      themeMapIfNeeded(map, themedPaletteRef, propsRef.current.palette);
      collapseCompactAttribution(map, attributionCollapsedRef);
    });
    map.on('idle', () => {
      themeMapIfNeeded(map, themedPaletteRef, propsRef.current.palette);
      collapseCompactAttribution(map, attributionCollapsedRef);
    });

    // Vertical infinite scroll (2D VERTICAL INFINITE SCROLL): Web Mercator has
    // no periodic latitude axis — the projection's scale diverges at the
    // poles, so MapLibre (like every Mercator renderer) clamps the camera to
    // PoleWrap.LAT_LIMIT. Rather than let a further upward/downward pan just
    // stick at that ceiling/floor, once the reported center pins there this
    // jumps the camera to the opposite meridian at the same distance back
    // from the boundary (PoleWrap.flip) — the same operation as walking over
    // the pole and continuing on the far side. This one hook covers every
    // camera driver uniformly (native drag, D-pad pan, FLY_TO, the 2D/3D
    // reframe) since they all funnel through this single 'move' event.
    // Honest limitation: the flip is a discrete meridian jump, not a
    // continuously interpolated wrap — a literal seamless crossing is not
    // renderable in a flat Mercator projection, so this is the smoothest
    // achievable behavior at the pole itself, not a gapless one.
    map.on('move', () => {
      const center = map.getCenter();
      if (PoleWrap.isPinned(center.lat) && !poleFlippedRef.current) {
        poleFlippedRef.current = true;
        const flipped = PoleWrap.flip(center.lat, center.lng);
        // jumpTo re-fires 'move' synchronously — the re-entrant call below
        // (now unpinned) reports the flipped camera; this invocation returns
        // without reporting the stale, still-pinned one.
        map.jumpTo({ 'center': [flipped.lng, flipped.lat] });
        return;
      }
      if (!PoleWrap.isPinned(center.lat)) {
        poleFlippedRef.current = false;
      }
      const camera: CameraType = {
        'bearing': map.getBearing(),
        'latitude': center.lat,
        'longitude': center.lng,
        'pitch': map.getPitch(),
        'zoom': map.getZoom()
      };
      lastCameraRef.current = camera;
      propsRef.current.onViewStateChange({ ...propsRef.current.viewState, ...camera });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      styleLoadedRef.current = false;
      themedPaletteRef.current = undefined;
    };
    // Deliberately mount-once: the map instance persists for the component's
    // lifetime; all per-render updates below use `propsRef` and dedicated
    // effects instead of recreating the map.
  }, []);

  // Data layers change every render (F-PERF-2 static/dynamic split still
  // applies upstream) — forward them to the overlay without touching the map.
  useEffect(() => {
    overlayRef.current?.setProps({ 'layers': props.layers });
  }, [props.layers]);

  // Repaint the basemap on palette change (F-U-9: the basemap themes exactly
  // like the rest of the UI, on SET_THEME) — themeMapIfNeeded's own guard
  // makes this a no-op if 'load'/'styledata'/'idle' already converged.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !styleLoadedRef.current) { return; }
    themeMapIfNeeded(map, themedPaletteRef, props.palette);
  }, [props.palette]);

  // Push camera moves that originated OUTSIDE this map (D-pad pan/zoom/fit,
  // FLY_TO, the 2D/3D reframe, the idle/ready camera reset) into MapLibre.
  // Skips pushes that only echo what 'move' just read out, so dragging the
  // map doesn't fight itself.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null) { return; }
    const target = cameraOf(props.viewState);
    if (lastCameraRef.current !== null && !cameraDiffers(target, lastCameraRef.current)) {
      return;
    }
    lastCameraRef.current = target;
    map.easeTo({
      'bearing': target.bearing,
      'center': [target.longitude, target.latitude],
      'duration': transitionDurationMs(props.viewState.transitionDuration),
      'pitch': target.pitch,
      'zoom': target.zoom
    });
  }, [props.viewState]);

  useEffect(() => {
    const container = containerRef.current;
    const map = mapRef.current;
    if (container === null || map === null || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  return <div ref={containerRef} style={CONTAINER_STYLE} />;
}
