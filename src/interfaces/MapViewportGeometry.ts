import type { GlobeViewState, MapViewState } from '@deck.gl/core';

import { _GlobeViewport, WebMercatorViewport } from '@deck.gl/core';

type MapModeType = '2d' | '3d';

type ViewportLngIntervalType = {
  readonly 'maxLng': number;
  readonly 'minLng': number;
};

type MapViewportGeometryType = {
  readonly 'height': number;
  readonly 'key': string;
  readonly 'latMax': number;
  readonly 'latMin': number;
  readonly 'lngIntervals': readonly ViewportLngIntervalType[];
  readonly 'mode': MapModeType;
  readonly 'normalizedCenterLng': number;
  readonly 'strategy': 'globe-visible-region' | 'mercator-bbox';
  readonly 'width': number;
};

type ViewportInputType = Pick<GlobeViewState | MapViewState, 'latitude' | 'longitude' | 'zoom'> & {
  readonly 'height': number;
  readonly 'mode': MapModeType;
  readonly 'width': number;
};

const LNG_EPSILON = 1e-6;

function clampLat(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-90, Math.min(90, value));
}

function normalizeLng(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const wrapped = ((value + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 && value > 180 ? 180 : wrapped;
}

function keyOfNumber(value: number): string {
  return Number.isFinite(value) ? value.toFixed(6) : 'nan';
}

function splitLngIntervals(minLng: number, maxLng: number, centerLng: number): readonly ViewportLngIntervalType[] {
  if (!Number.isFinite(minLng) || !Number.isFinite(maxLng)) {
    return [{ 'maxLng': 180, 'minLng': -180 }];
  }
  const span = maxLng - minLng;
  if (!Number.isFinite(span) || span >= 360 - LNG_EPSILON) {
    return [{ 'maxLng': 180, 'minLng': -180 }];
  }
  const normalizedMin = normalizeLng(minLng);
  const normalizedMax = normalizeLng(maxLng);
  if (normalizedMin <= normalizedMax) {
    return [{ 'maxLng': normalizedMax, 'minLng': normalizedMin }];
  }
  if (normalizeLng(centerLng) >= normalizedMin || normalizeLng(centerLng) <= normalizedMax) {
    return [
      { 'maxLng': 180, 'minLng': normalizedMin },
      { 'maxLng': normalizedMax, 'minLng': -180 }
    ];
  }
  return [
    { 'maxLng': 180, 'minLng': normalizedMin },
    { 'maxLng': normalizedMax, 'minLng': -180 }
  ];
}

export class MapViewportGeometry {

  static fromViewState(view: ViewportInputType): MapViewportGeometryType {
    const width = Math.max(0, Math.floor(view.width));
    const height = Math.max(0, Math.floor(view.height));
    const strategy = view.mode === '3d' ? 'globe-visible-region' : 'mercator-bbox';
    const viewport = view.mode === '3d'
      ? new _GlobeViewport({
        'height': height || 1,
        'latitude': view.latitude,
        'longitude': view.longitude,
        'width': width || 1,
        'zoom': view.zoom
      })
      : new WebMercatorViewport({
        'height': height || 1,
        'latitude': view.latitude,
        'longitude': view.longitude,
        'width': width || 1,
        'zoom': view.zoom
      });
    const [rawMinLng, rawMinLat, rawMaxLng, rawMaxLat] = viewport.getBounds();
    const normalizedCenterLng = normalizeLng(view.longitude);
    const latMin = clampLat(Math.min(rawMinLat, rawMaxLat));
    const latMax = clampLat(Math.max(rawMinLat, rawMaxLat));
    const lngIntervals = splitLngIntervals(rawMinLng, rawMaxLng, normalizedCenterLng);
    const key = [
      view.mode,
      width,
      height,
      keyOfNumber(latMin),
      keyOfNumber(latMax),
      keyOfNumber(normalizedCenterLng),
      ...lngIntervals.map((interval) => {
        const result = `${keyOfNumber(interval.minLng)}:${keyOfNumber(interval.maxLng)}`;
        return result;
      })
    ].join('|');
    return {
      'height': height,
      'key': key,
      'latMax': latMax,
      'latMin': latMin,
      'lngIntervals': lngIntervals,
      'mode': view.mode,
      'normalizedCenterLng': normalizedCenterLng,
      'strategy': strategy,
      'width': width
    };
  }

}
