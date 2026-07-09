/**
 * Onboarding — persistent onboarding state for the platform tour.
 *
 * Stores onboarding completion in localStorage via PersistedStore.
 * Deterministic; no LLM dependency.
 *
 * API:
 *   Onboarding.state()     — current persisted state (or fresh defaults when
 *     absent)
 *   Onboarding.isComplete() — true when the user has finished or skipped the
 *     tour
 *   Onboarding.syncProgress() — merges completed step ids from real app usage
 *   Onboarding.complete()  — mark the tour complete and persist
 *   Onboarding.markIntroShown() — persist that the intro copy already showed
 *   Onboarding.reset()     — clear all onboarding state (for dev/test)
 *   Onboarding.subscribe() — register a listener for state changes
 *
 * @module
 */

import type { StoreEventType } from '../../storage/StoreEventType.js';
import type { StoreListenerType } from '../../storage/StoreListenerType.js';
import type { OnboardingStateType } from './OnboardingStateType.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';

// ── Module-level singleton store ──────────────────────────────────────────────

const _store = new PersistedStore<OnboardingStateType>(StorageKeys.ONBOARDING);

const _DEFAULTS: OnboardingStateType = { 'complete': false, 'completedStepIds': [], 'introShown': false };

function withDefaults(state: OnboardingStateType | null): OnboardingStateType {
  if (state === null) { return _DEFAULTS; }
  return {
    'complete': state.complete === true,
    'completedStepIds': Array.from(new Set(state.completedStepIds ?? [])),
    'introShown': state.introShown === true
  };
}

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace Onboarding {

  /** Returns the current onboarding state, defaulting to the fresh-run state. */
  export function state(): OnboardingStateType {
    const result = withDefaults(_store.get());
    return result;
  }

  /** True when the user has completed or skipped the onboarding tour. */
  export function isComplete(): boolean {
    const result = state().complete;
    return result;
  }

  export function markIntroShown(): void {
    const current = state();
    if (current.introShown) { return; }
    _store.set({ ...current, 'introShown': true });
  }

  export function complete(): void {
    const current = state();
    if (current.complete) { return; }
    _store.set({ ...current, 'complete': true });
  }

  export function syncProgress(completedStepIds: readonly string[], isComplete: boolean): void {
    const current = state();
    const nextCompletedStepIds = Array.from(new Set([...current.completedStepIds, ...completedStepIds]));
    const nextComplete = current.complete || isComplete;
    const shouldPersist = current.complete !== nextComplete
      || current.completedStepIds.length !== nextCompletedStepIds.length
      || current.completedStepIds.some((stepId, index) => { return stepId !== nextCompletedStepIds[index]; });
    if (!shouldPersist) { return; }
    _store.set({
      ...current,
      'complete': nextComplete,
      'completedStepIds': nextCompletedStepIds
    });
  }

  /**
   * Clear all onboarding state from localStorage, resetting to the fresh-run
   * defaults on next access. Intended for dev tooling and test teardown.
   */
  export function reset(): void {
    _store.clear();
  }

  /**
   * Subscribe to onboarding state changes.
   * Returns an unsubscribe function — call it to stop receiving events.
   */
  export function subscribe(listener: StoreListenerType<OnboardingStateType>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }

  /**
   * Expose the raw StoreEventType for typed listener signatures.
   * Re-exported so callers do not need to import from PersistedStore directly.
   */
  export type EventType = StoreEventType<OnboardingStateType>;

}
