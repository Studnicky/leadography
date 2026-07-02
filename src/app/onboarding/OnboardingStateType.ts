/**
 * OnboardingStateType — persisted onboarding state shape.
 *
 * `{ complete: boolean, step: number }` stored in localStorage via PersistedStore.
 *
 * @module
 */

export type OnboardingStateType = {
  'complete': boolean;
  'step': number;
};
