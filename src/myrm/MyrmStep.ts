/**
 * MyrmStep — per-step forced-output schema for the Myrm ReAct loop.
 *
 * Each loop iteration the LLM emits exactly one MyrmStep. The step carries a
 * thought (internal reasoning), an optional action (capability invocation), and
 * an optional final answer. Exactly one of action or final is non-null per step:
 *
 *   - action non-null, final null  → query or command, then observe and continue.
 *   - final non-null, action null  → loop ends; final is returned to the user.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

export namespace MyrmStep {

  export const Schema = {
    '$id': 'urn:leadography:myrm:step',
    'additionalProperties': false,
    'description': 'One step in the Myrm ReAct loop. Emit action with final:null to invoke a capability and continue reasoning, or final with action:null to end the loop and return the answer to the user. Never emit both non-null or both null simultaneously.',
    'examples': [
      {
        'action': {
          'args': { 'pocketId': 'geo:us:ca:los-angeles' },
          'capability': 'evidence'
        },
        'final': null,
        'thought': 'The user is asking why Los Angeles has a low score. I should fetch its evidence records first.'
      },
      {
        'action': null,
        'final': 'The Los Angeles pocket scores 0.31 (poison tier) because the contamination signal is 0.82 — the source has a high rate of Kalman-detected click spikes.',
        'thought': 'I have the evidence. The contamination signal explains the low score. I can answer now.'
      }
    ],
    'properties': {
      'action': {
        'anyOf': [
          {
            'additionalProperties': false,
            'description': 'The capability to invoke and its arguments. Set to null when emitting a final answer.',
            'properties': {
              'args': {
                'description': 'Arguments for the chosen capability; shape depends on the capability (see catalog). May be an empty object for no-arg capabilities.',
                'type': 'object'
              },
              'capability': {
                'description': 'The registered capability name to invoke. Must be one of the 26 registered Myrm capabilities.',
                'enum': [
                  'evidence',
                  'drilldown',
                  'provenance',
                  'semantic-search',
                  'insight-rows',
                  'list-insights',
                  'list-pockets',
                  'describe-schema',
                  'list-anomalies',
                  'explain-pocket',
                  'trace-lineage',
                  'explain-bad-data',
                  'navigate',
                  'select',
                  'open-drilldown',
                  'set-group-by',
                  'set-map-mode',
                  'show-insight',
                  'show-search',
                  'tune-config',
                  'set-thresholds',
                  'retune',
                  'export-download',
                  'run-experiment',
                  'generate-demo',
                  'set-gen-config'
                ],
                'type': 'string'
              }
            },
            'required': ['capability', 'args'],
            'type': 'object'
          },
          { 'type': 'null' }
        ],
        'description': 'Capability invocation for this step, or null when the step ends the loop with a final answer.'
      },
      'final': {
        'anyOf': [
          { 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The final natural-language answer to return to the user. Non-null only when ending the loop; null on every intermediate action step.'
      },
      'thought': {
        'description': 'The model\'s internal reasoning for this step: what it knows, what it still needs, and why it chose this action or final answer.',
        'type': 'string'
      }
    },
    'required': ['thought', 'action', 'final'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
