/**
 * ExplainerToolPlan — LLM forced-output schema for tool selection.
 *
 * The model is shown the numbered ToolCatalog and returns 1-based indices
 * identifying which tools to call before composing the reply.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

export namespace ExplainerToolPlan {

  export const Schema = {
    '$id': 'urn:leadography:explain:tool-plan',
    'additionalProperties': false,
    'description': 'Select the tools needed to answer the user. Return 1-based indices into the numbered tool catalog shown in the prompt. Return an empty array if no tool calls are needed.',
    'examples': [
      { 'tools': [1] },
      { 'tools': [1, 2] }
    ],
    'properties': {
      'tools': {
        'description': '1-based indices into the tool catalog. Index 1 is pocket-evidence, 2 is pocket-drilldown, 3 is insight-preset, 4 is semantic-search, 5 is schema-describe, 6 is all-pockets-summary.',
        'items': { 'minimum': 1, 'type': 'integer' },
        'type': 'array'
      }
    },
    'required': ['tools'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
