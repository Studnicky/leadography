/**
 * OnboardingStepType — one ordered step in the platform onboarding tour.
 *
 * @module
 */

import type { AppStateType } from '../machine/AppStateType.js';
import type { StagePhaseType } from '../machine/StagePhaseType.js';

export type OnboardingStepType = {
  /** Stable persisted id for this step. */
  'id': string;
  /** Short task label for the onboarding checklist. */
  'title': string;
  /** Guided-tour coaching text for this step. */
  'narration': string;
  /** True when normal app usage has satisfied this step. */
  'isSatisfied': (state: AppStateType) => boolean;
  /**
   * Optional phase barrier for status copy while this step is underway.
   */
  'waitForPhase'?: StagePhaseType;
};
