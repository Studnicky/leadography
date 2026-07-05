/**
 * OnboardingStepType — one ordered step in the platform onboarding tour.
 *
 * @module
 */

import type { AppEventType } from '../machine/AppEvent.js';

export type OnboardingStepType = {
  /**
   * Factory returning one or more AppEvents to dispatch when this step is entered.
   * null when the step only narrates without triggering a UI change.
   */
  'action': (() => AppEventType[]) | null;
  /** Guided-tour coaching text for this step. */
  'narration': string;
  /**
   * When true, the "Next" control is disabled until state.stage.phase === 'ready'.
   * Used for the generate step so the user cannot advance before data loads.
   */
  'waitForReady': boolean;
};
