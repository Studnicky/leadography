/**
 * OnboardingScript — deterministic, ordered onboarding steps for the Myrm-driven tour.
 *
 * Derived from docs/ONBOARDING-STEPS.md. Each step carries:
 *   narration   — Myrm's message for this step.
 *   action      — factory returning AppEvents to dispatch on step entry, or null.
 *   waitForReady — when true, MyrmPanel delays "Next" until stage.phase === 'ready'.
 *
 * Requires NO LLM. All narrations are deterministic strings. Actions dispatch
 * through the existing FSM so the UI reflects every step (data loads, tabs switch).
 *
 * Step sequence:
 *   0 — Goal statement (truth-layer thesis)
 *   1 — Load GOOD_SAMPLE demo data via generate-demo path (blocks until ready)
 *   2 — Map orientation + open Pockets tab
 *   3 — Drilldown tab
 *   4 — Anomalies tab
 *   5 — Data Gaps tab
 *   6 — Insights tab + tour-complete narration
 *
 * @module
 */

import type { AppEventType } from '../machine/AppEvent.js';

import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export type OnboardingStepType = {
  /**
   * Factory returning one or more AppEvents to dispatch when this step is entered.
   * null when the step only narrates without triggering a UI change.
   */
  'action': (() => AppEventType[]) | null;
  /** Myrm's narration message for this step. */
  'narration': string;
  /**
   * When true, the "Next" control is disabled until state.stage.phase === 'ready'.
   * Used for the generate step so the user cannot advance before data loads.
   */
  'waitForReady': boolean;
};

// ── Script ────────────────────────────────────────────────────────────────────

const _steps: readonly OnboardingStepType[] = [

  // Step 0 — Goal statement
  {
    'action': null,
    'narration':
      'Leadography is the truth layer: it shows where reported ad performance diverges from real downstream value by geography and local time. '
      + 'Spend looks great on a dashboard — but certain geos, publishers, or dayparts quietly drain budget while delivering nothing. '
      + 'This tour will load a demo dataset and walk you through the tools that expose those gaps.',
    'waitForReady': false
  },

  // Step 1 — Load GOOD_SAMPLE demo data
  {
    'action': (): AppEventType[] => {
      const good = GenConfigEntity.GOOD_SAMPLE;
      return [
        { 'genConfig': good, 'type': 'GEN_CONFIG_CHANGE' },
        { 'type': 'GENERATE_INGEST' }
      ];
    },
    'narration':
      'Loading a demo dataset now — Google Ads + Everflow, 5,000 records, seed 1337. '
      + 'These two platforms combine an ad spend source (clicks, impressions, cost) with an affiliate postback network (leads, approvals, payouts). '
      + 'That join is the core truth-layer claim: where reported click volume does not match approved downstream value. '
      + 'The map will fill in as records ingest — I\'ll tell you when it\'s ready.',
    'waitForReady': true
  },

  // Step 2 — Map orientation + Pockets tab
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'The map is ready. Each node is a traffic pocket — a geo segment where signals cluster. '
      + 'Color indicates tier: green (Scale) means this pocket is performing and you should increase spend; '
      + 'red (Poison) means suppress it — real downstream value is not flowing through; '
      + 'amber (Watchlist/Uncertain) means investigate before acting. '
      + 'Node size reflects record volume. Opening Pockets now so you can explore the ranked list.',
    'waitForReady': false
  },

  // Step 3 — Drilldown tab
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'The Drilldown tab breaks a selected pocket down by any dimension — device, daypart, source, publisher, offer. '
      + 'Click any pocket on the map to select it, then come here to see exactly which sub-segment is poisoning the aggregate. '
      + 'A pocket that looks amber overall may contain a single device or daypart that is fully poisoned, hiding in the average.',
    'waitForReady': false
  },

  // Step 4 — Anomalies tab
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'anomalies', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'The Anomalies tab surfaces statistical outliers — pockets where a dimension\'s behavior is extreme relative to the rest of the dataset. '
      + 'Critical anomalies (red) often indicate fraud patterns, broken affiliate feeds, or a publisher sending fabricated traffic. '
      + 'High anomalies (orange) warrant investigation before scaling. '
      + 'Each entry shows the pocket, the dimension, and the z-score so you can triage quickly.',
    'waitForReady': false
  },

  // Step 5 — Data Gaps tab
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'Data Gaps shows which pockets are missing key signals — no geo, no timestamp, no source tag. '
      + 'Missing signals degrade a pocket\'s score confidence. '
      + 'A "poison" verdict on an under-signaled pocket is less reliable than on a fully-signaled one. '
      + 'Fix your feed upstream, or use this tab to identify which vendors are sending incomplete data.',
    'waitForReady': false
  },

  // Step 6 — Insights tab + tour complete
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'insights', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'Insights runs named analytical queries across all pockets at once — rotten publishers, top sources, funnel drop-off, spend-to-approval ratio. '
      + 'Use these to surface the macro picture before drilling into individual pockets. '
      + 'Tour complete. Ask me anything: "What are the top scoring pockets?", "Show me rotten publishers.", '
      + 'or "Why is this pocket poisoned?" — I\'m here to reason over your traffic data.',
    'waitForReady': false
  }

];

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace OnboardingScript {

  /** Ordered onboarding steps. Immutable. */
  export const steps: readonly OnboardingStepType[] = _steps;

  /** Index of the step that triggers async demo-data generation. */
  export const GENERATE_STEP_INDEX = 1;

  /** Index of the final step. Advancing past this index completes onboarding. */
  export const LAST_STEP_INDEX = _steps.length - 1;

}
