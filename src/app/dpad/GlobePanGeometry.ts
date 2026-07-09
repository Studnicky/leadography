import type { MapViewportGeometry } from '../../interfaces/MapViewportGeometry.js';

import { CoordinateGeometry } from '../../interfaces/CoordinateGeometry.js';

type ViewStateType = {
  readonly 'latitude': number;
  readonly 'longitude': number;
};

type ViewportGeometryType = ReturnType<typeof MapViewportGeometry.fromViewState>;

// Kept off the true pole (90) — deck.gl's globe orbit camera has a
// degenerate up-vector exactly at latitude ±90, so the pannable range stops
// short of it.
const GLOBE_PAN_LAT_BOUND = 85;

function intervalSpan(intervals: ViewportGeometryType['lngIntervals']): number {
  let span = 0;
  for (const interval of intervals) {
    span += Math.max(0, interval.maxLng - interval.minLng);
  }
  return Math.min(360, Math.max(0, span));
}

export class GlobePanGeometry {

  static pan(
    view: ViewStateType,
    geometry: ViewportGeometryType,
    dxPx: number,
    dyPx: number
  ): ViewStateType {
    const width = geometry.width > 0 ? geometry.width : 1;
    const height = geometry.height > 0 ? geometry.height : 1;
    const latSpan = Math.max(0.000001, geometry.latMax - geometry.latMin);
    const lngSpan = Math.max(0.000001, intervalSpan(geometry.lngIntervals));
    return {
      'latitude': CoordinateGeometry.clampLat(view.latitude - dyPx * latSpan / height, GLOBE_PAN_LAT_BOUND),
      'longitude': CoordinateGeometry.normalizeLng(view.longitude + dxPx * lngSpan / width)
    };
  }

}
