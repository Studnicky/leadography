import type { GlobeViewState, MapViewState } from '@deck.gl/core';

import { LinearInterpolator } from '@deck.gl/core';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

import { MapViewportGeometry } from '../../interfaces/MapViewportGeometry.js';
import { GlobePanGeometry } from './GlobePanGeometry.js';
import { MajorityFit } from './MajorityFit.js';

type ViewStateType = GlobeViewState | MapViewState;
// Derived from MajorityFit.compute's own parameter shape (not re-declared)
// so this can never structurally drift from what the majority-fit heuristic
// actually consumes.
type PocketPoint = Parameters<typeof MajorityFit.compute>[0][number];

const CANVAS_W = 800;
const CANVAS_H = 600;
const GLOBE_FIT_ZOOM = 0.4;
const TRANSITION_MS = 250;

class Plottable {
  static filter(pockets: readonly PocketPoint[]): PocketPoint[] {
    const result = pockets.filter(
      (p) => {return Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0);}
    );
    return result;
  }
}

function normalizeLng(lng: number): number {
  let result = lng % 360;
  if (result < -180) { result += 360; }
  if (result >= 180) { result -= 360; }
  return result;
}

function circularMeanLng(points: readonly PocketPoint[]): number {
  let sumSin = 0;
  let sumCos = 0;
  let totalWeight = 0;
  for (const point of points) {
    const weight = Math.max(1, point.count);
    const rad = point.lng * Math.PI / 180;
    sumSin += Math.sin(rad) * weight;
    sumCos += Math.cos(rad) * weight;
    totalWeight += weight;
  }
  if (totalWeight === 0 || (Math.abs(sumSin) < 1e-9 && Math.abs(sumCos) < 1e-9)) {
    const mean = points.reduce((s, p) => {return s + p.lng * Math.max(1, p.count);}, 0) / Math.max(1, totalWeight);
    return normalizeLng(mean);
  }
  return normalizeLng(Math.atan2(sumSin, sumCos) * 180 / Math.PI);
}

export class DeckGlobeController implements ViewControllerInterface {
  // Public so LeadoMap.tsx can set the SAME bounds on the GlobeViewState
  // (`minZoom`/`maxZoom`) that deck.gl's own GlobeController clamps live
  // mouse-wheel/pinch zoom against — without this, direct-interaction zoom
  // and the D-pad's button-driven zoom (clamped below) could drift apart.
  static readonly ZOOM_MIN = 0;
  static readonly ZOOM_MAX = 22;

  readonly capabilities = { 'rotate': true as const };

  readonly #setViewState: (updater: (prev: ViewStateType) => ViewStateType) => void;
  readonly #getPockets: () => readonly PocketPoint[];
  readonly #getViewportSize: () => { readonly 'height': number; readonly 'width': number };

  constructor(
    setViewState: (updater: (prev: ViewStateType) => ViewStateType) => void,
    getPockets: () => readonly PocketPoint[],
    getViewportSize: () => { readonly 'height': number; readonly 'width': number }
  ) {
    this.#setViewState = setViewState;
    this.#getPockets = getPockets;
    this.#getViewportSize = getViewportSize;
  }

  pan(dxPx: number, dyPx: number): void {
    this.#setViewState((prev) => {
      const size = this.#getViewportSize();
      const width = size.width > 0 ? size.width : CANVAS_W;
      const height = size.height > 0 ? size.height : CANVAS_H;
      const geometry = MapViewportGeometry.fromViewState({
        'height': height,
        'latitude': prev.latitude,
        'longitude': prev.longitude,
        'mode': '3d',
        'width': width,
        'zoom': prev.zoom
      });
      const next = GlobePanGeometry.pan(prev, geometry, dxPx, dyPx);
      return {
        ...prev,
        'latitude': next.latitude,
        'longitude': next.longitude,
        'transitionDuration': TRANSITION_MS,
        'transitionInterpolator': new LinearInterpolator(['longitude', 'latitude'])
      };
    });
  }

  zoomBy(factor: number): void {
    this.#setViewState((prev) => {
      const newZoom = Math.max(DeckGlobeController.ZOOM_MIN, Math.min(DeckGlobeController.ZOOM_MAX, prev.zoom + Math.log2(factor)));
      return {
        ...prev,
        'transitionDuration': TRANSITION_MS,
        'transitionInterpolator': new LinearInterpolator(['zoom']),
        'zoom': newZoom
      };
    });
  }

  /**
   * Fit the globe to the MAJORITY of the data (not its full extent) — the
   * pure math (count-weighted centroid + majority radius) lives in
   * `MajorityFit.compute`, kept deck.gl-free so it has direct unit-test
   * coverage. Zoom is chosen so `MajorityFit.COVERAGE` (80%) of the weighted
   * pocket mass fills the view: doubling the majority radius drops zoom by
   * one level (`log2`, the same doubling-per-level convention `zoomBy` uses
   * above) relative to `GLOBE_FIT_ZOOM`, the whole-world reference zoom used
   * for the empty-data fallback. Sparse outlier pockets on the far side of
   * the globe stay outside the fit when they are not part of the majority.
   */
  fit(): void {
    const pts = Plottable.filter(this.#getPockets());
    const majority = MajorityFit.compute(pts);
    if (majority === null) {
      this.#setViewState((prev) => {return { ...prev, 'latitude': 20, 'longitude': 0, 'zoom': GLOBE_FIT_ZOOM };});
      return;
    }
    const zoom = Math.max(DeckGlobeController.ZOOM_MIN, Math.min(DeckGlobeController.ZOOM_MAX, GLOBE_FIT_ZOOM + Math.log2(180 / majority.radiusDeg)));
    this.#setViewState((prev) => {return {
      ...prev,
      'latitude': majority.lat,
      'longitude': majority.lng,
      'zoom': zoom
    };});
  }

  center(): void {
    const pts = Plottable.filter(this.#getPockets());
    if (pts.length === 0) {return;}
    const lat = pts.reduce((s, p) => {return s + p.lat;}, 0) / pts.length;
    const lng = circularMeanLng(pts);
    this.#setViewState((prev) => {return {
      ...prev,
      'latitude': lat,
      'longitude': lng,
      'transitionDuration': TRANSITION_MS,
      'transitionInterpolator': new LinearInterpolator(['longitude', 'latitude'])
    };});
  }
}
