/**
 * OnboardingScript — deterministic, ordered onboarding steps for the platform tour.
 *
 * Derived from the README onboarding guide. Each step carries:
 *   title       — short checklist label
 *   narration   — coaching message for this step
 *   isSatisfied — completion predicate over live FSM state
 *   waitForPhase— optional ingest milestone used for status copy
 *
 * Requires NO LLM. All narrations are deterministic strings. The tour never
 * drives the app directly; normal app usage satisfies the same steps.
 *
 * Step sequence:
 *   0 — Load data
 *   1 — Use the pockets readout
 *   2 — Interact with drilldown
 *   3 — Visit anomalies
 *   4 — Visit data gaps
 *   5 — Visit enrichments
 *
 * @module
 */

import type { AppStateType } from '../machine/AppStateType.js';
import type { OnboardingStepType } from './OnboardingStepType.js';

import { StagePhaseGate } from '../machine/StagePhaseGate.js';

// ── Script ────────────────────────────────────────────────────────────────────

function hasUsableData(state: AppStateType): boolean {
  const result = StagePhaseGate.canAdvanceFrom(state, StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN'));
  return result;
}

const _steps: readonly OnboardingStepType[] = [
  {
    'id': 'load-data',
    'isSatisfied': hasUsableData,
    'narration':
      'Bring in data first. Upload your own export in the left rail or use Try it now to add sample data. '
      + 'Leadography parses rows, reifies the graph, then updates the vector index. '
      + 'The app unlocks progressively as those ingest phases complete.',
    'title': 'Load data',
    'waitForPhase': StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN')
  },
  {
    'id': 'use-pockets',
    'isSatisfied': (state) => { return hasUsableData(state) && state.mapReady && state.ui.visitedBottomTabs.pockets === true; },
    'narration':
      'Use the map and Pockets readout together. Each node is a traffic pocket and the Pockets tab ranks them by performance so you can scan what to scale, cut, or investigate.',
    'title': 'Use pockets',
    'waitForPhase': StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN')
  },
  {
    'id': 'use-drilldown',
    'isSatisfied': (state) => { return hasUsableData(state) && state.ui.drilldownInteracted; },
    'narration':
      'Use the Drilldown controls in the left rail. Change filters, groups, or date scope, or select a pocket and inspect how the current slice changes across the map, graph, and readouts.',
    'title': 'Use drilldown',
    'waitForPhase': StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN')
  },
  {
    'id': 'visit-anomalies',
    'isSatisfied': (state) => { return hasUsableData(state) && state.ui.visitedBottomTabs.anomalies === true; },
    'narration':
      'Open Anomalies to inspect statistically extreme pockets. This is where fraud patterns, broken feeds, and unusually bad traffic often surface first.',
    'title': 'Visit anomalies',
    'waitForPhase': StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN')
  },
  {
    'id': 'visit-data-gaps',
    'isSatisfied': (state) => { return hasUsableData(state) && state.ui.visitedBottomTabs['data-gaps'] === true; },
    'narration':
      'Open Data Gaps to see where upstream feeds are missing geo, timestamp, or source signal. Missing signal lowers confidence and explains why some pockets remain uncertain.',
    'title': 'Visit data gaps',
    'waitForPhase': StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN')
  },
  {
    'id': 'visit-enrichments',
    'isSatisfied': (state) => { return hasUsableData(state) && state.ui.visitedBottomTabs.enrichments === true; },
    'narration':
      'Open Enrichments to review the automated insight and experiment output. This is where semantic search, named analyses, and experiment emissions turn loaded data into action.',
    'title': 'Visit enrichments',
    'waitForPhase': 'ready'
  }
];

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace OnboardingScript {

  export const INTRO =
    'Leadography is the platform truth layer: it shows where reported ad performance diverges from real downstream value by geography and local time. '
    + 'Spend can look healthy while certain geos, publishers, or dayparts quietly drain budget. '
    + 'Use the app normally and I will mark these onboarding tasks complete as you go.';

  /** Ordered onboarding steps. Immutable. */
  export const steps: readonly OnboardingStepType[] = _steps;

  export const LAST_STEP_INDEX = _steps.length - 1;

  export function completedStepIds(state: AppStateType): readonly string[] {
    const result = steps.filter((step) => { const result = step.isSatisfied(state);
      return result; }).map((step) => { const result = step.id;
      return result; });
    return result;
  }

  export function firstIncompleteStepIndex(completedStepIds: readonly string[]): number {
    const completed = new Set(completedStepIds);
    const index = steps.findIndex((step) => { return !completed.has(step.id); });
    return index === -1 ? LAST_STEP_INDEX : index;
  }

}
