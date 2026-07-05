/**
 * ExperimentDeepLink — shared dispatch pattern behind the "Run holdout test" /
 * "Compare landing pages" CTAs in EvidenceView.tsx and DrilldownPanel.tsx
 * (F-S-2 step 2). Runs the named analysis and navigates to the elevated
 * Experiments surface with the originating pocket preselected, so
 * ExperimentsPanel can highlight that pocket's row once results land.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';

export class ExperimentDeepLink {
  /** Dispatches a pocket projection, runs `analysis`, then opens Experiments with `pocketId` preselected. */
  static open(
    dispatch: (event: AppEventType) => void,
    analysis: Protocol.ExperimentAnalysisType,
    drilldownConfig: DrillDownConfig.Type,
    groupBy: readonly string[],
    pocketId: string
  ): void {
    const now = Date.now().toString();
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
      'queryId': `dd-exp-${now}`,
      'scope': DrilldownScope.pocket(pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'experiments', 'values': [pocketId] } }),
      'type': 'RUN_DRILLDOWN'
    });
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': `exp-${now}`, 'type': 'RUN_EXPERIMENT' });
    dispatch({ 'preselectPocketId': pocketId, 'tab': 'experiments', 'type': 'SET_BOTTOM_TAB' });
  }
}
