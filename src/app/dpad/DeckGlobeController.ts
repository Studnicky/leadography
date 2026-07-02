import type { GlobeViewState, MapViewState } from '@deck.gl/core';

import { LinearInterpolator } from '@deck.gl/core';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

type ViewStateType = GlobeViewState | MapViewState;
type PocketPoint = { readonly 'lat': number; readonly 'lng': number };

const DEG_PER_PX = 0.3;
const ZOOM_MIN = 0;
const ZOOM_MAX = 22;
const GLOBE_FIT_ZOOM = 0.4;
const TRANSITION_MS = 250;
const LAT_MAX = 85;
const LAT_MIN = -85;

class Plottable {
  static filter(pockets: readonly PocketPoint[]): PocketPoint[] {
    const result = pockets.filter(
      (p) => {return Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0);}
    );
    return result;
  }
}

export class DeckGlobeController implements ViewControllerInterface {
  readonly capabilities = { 'rotate': true as const };

  readonly #setViewState: (updater: (prev: ViewStateType) => ViewStateType) => void;
  readonly #getPockets: () => readonly PocketPoint[];

  constructor(
    setViewState: (updater: (prev: ViewStateType) => ViewStateType) => void,
    getPockets: () => readonly PocketPoint[]
  ) {
    this.#setViewState = setViewState;
    this.#getPockets = getPockets;
  }

  pan(dxPx: number, dyPx: number): void {
    this.#setViewState((prev) => {
      const newLat = Math.max(LAT_MIN, Math.min(LAT_MAX, prev.latitude - dyPx * DEG_PER_PX));
      const newLng = prev.longitude + dxPx * DEG_PER_PX;
      return {
        ...prev,
        'latitude': newLat,
        'longitude': newLng,
        'transitionDuration': TRANSITION_MS,
        'transitionInterpolator': new LinearInterpolator(['longitude', 'latitude'])
      };
    });
  }

  zoomBy(factor: number): void {
    this.#setViewState((prev) => {
      const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, prev.zoom + Math.log2(factor)));
      return {
        ...prev,
        'transitionDuration': TRANSITION_MS,
        'transitionInterpolator': new LinearInterpolator(['zoom']),
        'zoom': newZoom
      };
    });
  }

  fit(): void {
    const pts = Plottable.filter(this.#getPockets());
    const lat = pts.length > 0 ? pts.reduce((s, p) => {return s + p.lat;}, 0) / pts.length : 20;
    const lng = pts.length > 0 ? pts.reduce((s, p) => {return s + p.lng;}, 0) / pts.length : 0;
    this.#setViewState((prev) => {return {
      ...prev,
      'latitude': lat,
      'longitude': lng,
      'zoom': GLOBE_FIT_ZOOM
    };});
  }

  center(): void {
    const pts = Plottable.filter(this.#getPockets());
    if (pts.length === 0) {return;}
    const lat = pts.reduce((s, p) => {return s + p.lat;}, 0) / pts.length;
    const lng = pts.reduce((s, p) => {return s + p.lng;}, 0) / pts.length;
    this.#setViewState((prev) => {return {
      ...prev,
      'latitude': lat,
      'longitude': lng,
      'transitionDuration': TRANSITION_MS,
      'transitionInterpolator': new LinearInterpolator(['longitude', 'latitude'])
    };});
  }
}
