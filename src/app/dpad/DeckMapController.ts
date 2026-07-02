import type { GlobeViewState, MapViewState } from '@deck.gl/core';

import { LinearInterpolator, WebMercatorViewport } from '@deck.gl/core';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

type ViewStateType = GlobeViewState | MapViewState;
type PocketPoint = { readonly 'lat': number; readonly 'lng': number };

const CANVAS_W = 800;
const CANVAS_H = 600;
const ZOOM_MIN = 0;
const ZOOM_MAX = 22;
const TRANSITION_MS = 250;

class Plottable {
  static filter(pockets: readonly PocketPoint[]): PocketPoint[] {
    const result = pockets.filter(
      (p) => {return Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0);}
    );
    return result;
  }
}

export class DeckMapController implements ViewControllerInterface {
  readonly capabilities = { 'rotate': false as const };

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
      const vp = new WebMercatorViewport({
        'height': CANVAS_H,
        'latitude': prev.latitude,
        'longitude': prev.longitude,
        'width': CANVAS_W,
        'zoom': prev.zoom
      });
      const [newLng = prev.longitude, newLat = prev.latitude] = vp.unproject([CANVAS_W / 2 + dxPx, CANVAS_H / 2 + dyPx]);
      return {
        ...prev,
        'latitude': newLat,
        'longitude': newLng,
        'transitionDuration': TRANSITION_MS,
        'transitionInterpolator': new LinearInterpolator(['longitude', 'latitude', 'zoom'])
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
    if (pts.length === 0) {return;}
    const lngs = pts.map((p) => { const result = p.lng; return result; });
    const lats = pts.map((p) => { const result = p.lat; return result; });
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)]
    ];
    const vp = new WebMercatorViewport({ 'height': CANVAS_H, 'latitude': 0, 'longitude': 0, 'width': CANVAS_W, 'zoom': 1 });
    const fitted = vp.fitBounds(bounds, { 'padding': 80 });
    this.#setViewState((prev) => {return {
      ...prev,
      'latitude': fitted.latitude,
      'longitude': fitted.longitude,
      'zoom': fitted.zoom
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
