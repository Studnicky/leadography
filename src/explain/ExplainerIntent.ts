/**
 * ExplainerIntent — LLM forced-output schema for intent classification.
 *
 * The model reads the conversation history and classifies the user's intent
 * into one of the canonical buckets. This is the first step in the
 * explain pipeline before tool selection and action planning.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

export namespace ExplainerIntent {

  export const Schema = {
    '$id': 'urn:leadography:explain:intent',
    'additionalProperties': false,
    'description': 'Classify the user intent from the conversation so far. Choose the single best-fit intent value from the enum.',
    'examples': [
      { 'intent': 'explain-metric' },
      { 'intent': 'find-pockets' }
    ],
    'properties': {
      'intent': {
        'description': 'The classified user intent. explain-metric: the user is asking why a score, tier, or signal value is what it is. find-pockets: the user wants to locate or enumerate pockets matching some criterion. navigate: the user wants to move to or focus on a specific pocket on the map. compare: the user wants to compare two or more pockets or metrics side-by-side. insight: the user is asking a broad analytical question best answered by a named insight preset. off-topic: the request is unrelated to leadography data.',
        'enum': ['explain-metric', 'find-pockets', 'navigate', 'compare', 'insight', 'off-topic'],
        'type': 'string'
      }
    },
    'required': ['intent'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
