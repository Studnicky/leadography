import type { GlobeViewState, MapViewState } from '@deck.gl/core';

/**
 * StageViewCache — module-level cache for `LeadoMap`'s camera view state,
 * surviving the component's unmount so switching Graph → Map → Graph
 * restores the camera position instead of resetting to a hardcoded default
 * (F-T-6 step 2).
 *
 * Deliberately NOT React state: `LeadoMap` fully unmounts when the stage
 * switches to Graph mode (per `MainStage.tsx`'s conditional render), so
 * anything held in that component's own `useState`/`useRef` is gone on
 * remount. A plain module-level static gives the cache the process lifetime
 * it needs without threading it through the FSM (which this task does not
 * own — see `LeadoMap.tsx`'s invalidation watch for how staleness is
 * detected from state the FSM already exposes, with no new machine field).
 *
 * @module
 */
export class StageViewCache {
  private static _viewState: GlobeViewState | MapViewState | null = null;

  /** Persists the current camera view state for the next remount. */
  static save(viewState: GlobeViewState | MapViewState): void {
    StageViewCache._viewState = viewState;
  }

  /** The last saved view state, or null if none is cached (or it was invalidated). */
  static restore(): GlobeViewState | MapViewState | null {
    const result = StageViewCache._viewState;
    return result;
  }

  /** Drops the cached view state — the next restore() returns null until the next save(). */
  static invalidate(): void {
    StageViewCache._viewState = null;
  }
}
