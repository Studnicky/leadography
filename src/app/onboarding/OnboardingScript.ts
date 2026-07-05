/**
 * OnboardingScript — deterministic, ordered onboarding steps for the platform tour.
 *
 * Derived from the README onboarding guide. Each step carries:
 *   narration   — coaching message for this step.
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
 *   3 — Drilldown controls and bottom readout
 *   4 — Anomalies tab
 *   5 — Data Gaps tab
 *   6 — Insights + tour-complete narration
 *
 * @module
 */

import type { AppEventType } from '../machine/AppEvent.js';
import type { OnboardingStepType } from './OnboardingStepType.js';

import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';

// ── Script ────────────────────────────────────────────────────────────────────

const _steps: readonly OnboardingStepType[] = [

  // Step 0 — Goal statement
  {
    'action': null,
    'narration':
      'Leadography is the platform truth layer: it shows where reported ad performance diverges from real downstream value by geography and local time. '
      + 'Spend can look healthy, but certain geos, publishers, or dayparts quietly drain budget while delivering nothing. '
      + 'This tour loads a demo dataset and walks through the full platform: map, drilldown, anomalies, data quality, insights, experiments, and tuning.',
    'waitForReady': false
  },

  // Step 1 — Add GOOD_SAMPLE demo data
  {
    'action': (): AppEventType[] => {
      const good = GenConfigEntity.GOOD_SAMPLE;
      return [
        { 'genConfig': good, 'type': 'GEN_CONFIG_CHANGE' },
        { 'type': 'GENERATE_INGEST' }
      ];
    },
    'narration':
      'Adding a demo dataset now: Google Ads + Everflow, 5,000 records, seed 1337. '
      + 'These two platforms combine an ad spend source (clicks, impressions, cost) with an affiliate postback network (leads, approvals, payouts). '
      + 'That join is the core truth-layer claim: where reported click volume does not match approved downstream value. '
      + 'It runs a lot better on high-end hardware, but this path uses your browser so we can keep this demo accessible and chip-costs low. '
      + 'You will see this in three phases: Load (rows are parsed and normalized), Reify (graph entities are built), then Embedding (vector index is updated). '
      + 'The map only becomes query-ready once all three finish. I\'ll keep you posted while it runs.',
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

  // Step 3 — Drilldown controls and current readout
  {
    'action': (): AppEventType[] => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},
    'narration':
      'The Drilldown sections in the left rail control how the app breaks a selected pocket down by dimension — scope filters, exact-value filters, and grouping order. '
      + 'Click any pocket on the map or in Pockets to select it, then read the current drilldown in the left rail instead of a bottom drawer. '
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
      + 'Fix your feed upstream, or use this tab to identify which vendors are sending incomplete data. '
      + 'That helps you narrow the search space before testing fixes.',
    'waitForReady': false
  },

  // Step 6 — Insights + tour complete
  {
    'action': (): AppEventType[] => {
      return [{ 'tab': 'insights', 'type': 'SET_BOTTOM_TAB' }];
    },
    'narration':
      'Insights runs named analytical queries across all pockets at once — rotten publishers, top sources, funnel drop-off, spend-to-approval ratio. '
      + 'Experiment workflows run controlled comparisons to validate changes, and Tuning lets you refine scoring, model choice, and thresholds for your dataset. '
      + 'Use those together with insights to confirm root cause before taking action. '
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
