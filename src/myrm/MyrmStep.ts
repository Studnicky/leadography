/**
 * MyrmStep — per-step forced-output schema for the Myrm ReAct loop.
 *
 * Each loop iteration the LLM emits exactly one MyrmStep: a thought (internal
 * reasoning) plus a `step` that is EITHER an action step (invoke a capability,
 * then observe and continue) OR a final step (end the loop, return the answer).
 * The union makes "exactly one of action/final" a structural guarantee — there
 * is no representable state with both or neither. The compiled Ajv `validate`
 * function is the runtime type-guard used against raw LLM output, which may be
 * syntactically valid JSON that does not conform to this shape.
 *
 * The `capability` enum must list every name in `MyrmCapabilities.registry`,
 * in registry order (queries then commands, in registration order) — a unit
 * test (`tests/unit/myrm-step-reliability.test.ts`) asserts the two stay in sync.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../schemas/FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

export namespace MyrmStep {

  export const Schema = {
    '$id': 'urn:leadography:myrm:step',
    'additionalProperties': false,
    'description': 'One step in the Myrm ReAct loop. `step` is either an action step (invoke a capability and continue reasoning) or a final step (end the loop and return the answer to the user) — never both, never neither.',
    'examples': [
      {
        'step': {
          'args': { 'pocketId': 'geo:us:ca:los-angeles' },
          'capability': 'evidence',
          'type': 'action'
        },
        'thought': 'The user is asking why Los Angeles has a low score. I should fetch its evidence records first.'
      },
      {
        'step': {
          'answer': 'The Los Angeles pocket scores 0.31 (poison tier) because the contamination signal is 0.82 — the source has a high rate of Kalman-detected click spikes.',
          'type': 'final'
        },
        'thought': 'I have the evidence. The contamination signal explains the low score. I can answer now.'
      }
    ],
    'properties': {
      'step': {
        'description': 'Exactly one of: an action invoking a capability, or a final answer ending the loop.',
        'oneOf': [
          {
            'additionalProperties': false,
            'description': 'Invoke a capability and continue reasoning after observing its result.',
            'properties': {
              'args': {
                'description': 'Arguments for the chosen capability; shape depends on the capability (see catalog). May be an empty object for no-arg capabilities.',
                'type': 'object'
              },
              'capability': {
                'description': 'The registered capability name to invoke. Must be one of the 41 registered Myrm capabilities (14 queries, 27 commands).',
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
                  'query-graph',
                  'compose-sparql',
                  'explain-bad-data',
                  'navigate',
                  'select',
                  'open-drilldown',
                  'set-group-by',
                  'set-map-mode',
                  'set-tier-filter',
                  'fit-view',
                  'focus-pocket',
                  'pan-view',
                  'zoom-view',
                  'show-insight',
                  'show-search',
                  'tune-config',
                  'set-thresholds',
                  'retune',
                  'export-download',
                  'run-experiment',
                  'set-bottom-tab',
                  'set-daypart',
                  'toggle-trips',
                  'set-theme',
                  'confirm-source',
                  'confirm-mapping',
                  'generate-demo',
                  'set-gen-config',
                  'set-llm-backend',
                  'recheck-llm-backends'
                ],
                'type': 'string'
              },
              'type': {
                'description': 'Discriminates this as an action step.',
                'enum': ['action'],
                'type': 'string'
              }
            },
            'required': ['type', 'capability', 'args'],
            'type': 'object'
          },
          {
            'additionalProperties': false,
            'description': 'End the loop and return the final answer to the user.',
            'properties': {
              'answer': {
                'description': 'The final natural-language answer to return to the user.',
                'type': 'string'
              },
              'type': {
                'description': 'Discriminates this as a final step.',
                'enum': ['final'],
                'type': 'string'
              }
            },
            'required': ['type', 'answer'],
            'type': 'object'
          }
        ]
      },
      'thought': {
        'description': 'The model\'s internal reasoning for this step: what it knows, what it still needs, and why it chose this action or final answer.',
        'type': 'string'
      }
    },
    'required': ['thought', 'step'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  /** Type-guard — returns true when `value` conforms to `MyrmStep.Type`, including the exactly-one-of-action/final invariant. */
  export const validate = _ajv.compile<Type>(Schema);

}
