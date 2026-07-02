/**
 * ExperimentDeepLink — shared dispatch pattern behind the "Run holdout test" /
 * "Compare landing pages" CTAs in EvidenceView.tsx and DrilldownPanel.tsx
 * (F-S-2 step 2). Runs the named analysis and navigates to the elevated
 * Experiments surface with the originating pocket preselected, so
 * ExperimentsPanel can highlight that pocket's row once results land.
 *
 * @module
 */

import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

export class ExperimentDeepLink {
  /** Dispatches RUN_EXPERIMENT for `analysis`, then SET_BOTTOM_TAB to Experiments with `pocketId` preselected. */
  static open(
    dispatch: (event: AppEventType) => void,
    analysis: Protocol.ExperimentAnalysisType,
    pocketId: string
  ): void {
    const queryId = `exp-${Date.now().toString()}`;
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' });
    dispatch({ 'preselectPocketId': pocketId, 'tab': 'experiments', 'type': 'SET_BOTTOM_TAB' });
  }
}
