import type { MapViewportGeometry } from '../../interfaces/MapViewportGeometry.js';

type ViewStateType = {
  readonly 'latitude': number;
  readonly 'longitude': number;
};

type ViewportGeometryType = ReturnType<typeof MapViewportGeometry.fromViewState>;

const LAT_MAX = 85;
const LAT_MIN = -85;

function clampLat(lat: number): number {
  if (!Number.isFinite(lat)) { return 0; }
  return Math.max(LAT_MIN, Math.min(LAT_MAX, lat));
}

function normalizeLng(lng: number): number {
  if (!Number.isFinite(lng)) { return 0; }
  let result = lng % 360;
  if (result < -180) { result += 360; }
  if (result >= 180) { result -= 360; }
  return result;
}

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
      'latitude': clampLat(view.latitude - dyPx * latSpan / height),
      'longitude': normalizeLng(view.longitude + dxPx * lngSpan / width)
    };
  }

}
