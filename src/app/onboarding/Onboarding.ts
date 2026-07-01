/**
 * Onboarding — persistent onboarding state for the Myrm-driven guided tour.
 *
 * Stores `{ complete: boolean, step: number }` in localStorage via PersistedStore.
 * Deterministic; no LLM dependency.
 *
 * API:
 *   Onboarding.state()     — current persisted state (or fresh defaults when absent)
 *   Onboarding.isComplete() — true when the user has finished or skipped the tour
 *   Onboarding.advance()   — increment the step counter and persist
 *   Onboarding.complete()  — mark the tour complete and persist
 *   Onboarding.reset()     — clear all onboarding state (for dev/test)
 *   Onboarding.subscribe() — register a listener for state changes
 *
 * @module
 */

import type { StoreEvent, StoreListener } from '../../storage/PersistedStore.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export type OnboardingStateType = {
  readonly 'complete': boolean;
  readonly 'step': number;
};

// ── Module-level singleton store ──────────────────────────────────────────────

const _store = new PersistedStore<OnboardingStateType>(StorageKeys.ONBOARDING);

const _DEFAULTS: OnboardingStateType = { 'complete': false, 'step': 0 };

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace Onboarding {

  /** Returns the current onboarding state, defaulting to { complete: false, step: 0 }. */
  export function state(): OnboardingStateType {
    const persisted = _store.get();
    return persisted ?? _DEFAULTS;
  }

  /** True when the user has completed or skipped the onboarding tour. */
  export function isComplete(): boolean {
    const result = state().complete;
    return result;
  }

  /**
   * Advance the onboarding step counter by one and persist.
   * Has no effect when onboarding is already complete.
   */
  export function advance(): void {
    const current = state();
    if (current.complete) { return; }
    _store.set({ 'complete': false, 'step': current.step + 1 });
  }

  /**
   * Mark the onboarding tour as complete and persist.
   * Preserves the current step so returning users keep their progress record.
   */
  export function complete(): void {
    const current = state();
    _store.set({ 'complete': true, 'step': current.step });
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
  export function subscribe(listener: StoreListener<OnboardingStateType>): () => void {
    const result = _store.subscribe(listener);
    return result;
  }

  /**
   * Expose the raw StoreEvent type for typed listener signatures.
   * Re-exported so callers do not need to import from PersistedStore directly.
   */
  export type EventType = StoreEvent<OnboardingStateType>;

}
