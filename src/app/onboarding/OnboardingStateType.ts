/**
 * OnboardingStateType — persisted onboarding state shape.
 *
 * Stores one-time onboarding dismissal plus the set of completed guidance
 * steps derived from normal app usage.
 *
 * @module
 */

export type OnboardingStateType = {
  'complete': boolean;
  'completedStepIds': string[];
  'introShown': boolean;
};
