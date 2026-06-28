import type { MapLibreMap } from 'maplibre-gl';

// ── Camera / projection constants ─────────────────────────────────────────────

const GLOBE_BEARING = -10;
const GLOBE_PITCH = 35;
const GLOBE_ZOOM = 2.5;
const TRANSITION_MS = 1200;

// ── MapCamera ─────────────────────────────────────────────────────────────────
// Manages MapLibre projection switching and smooth camera easeTo transitions
// between 2D (mercator, top-down) and 3D (globe, pitched) modes.

// Callers must only invoke these once the map style has loaded — the FSM gates
// them on `mapReady` (set by the MAP_READY event), so setProjection never runs
// before the style is ready.
export class MapCamera {
  static to2D(map: MapLibreMap): void {
    map.setProjection({ 'type': 'mercator' });
    map.easeTo({
      'bearing': 0,
      'duration': TRANSITION_MS,
      'pitch': 0
    });
  }

  static to3D(map: MapLibreMap): void {
    map.setProjection({ 'type': 'globe' });
    map.easeTo({
      'bearing': GLOBE_BEARING,
      'duration': TRANSITION_MS,
      'pitch': GLOBE_PITCH,
      'zoom': GLOBE_ZOOM
    });
  }
}
