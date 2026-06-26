/**
 * EntitySameAs schema — LLM-structured output asserting entity identity across
 * sources via owl:sameAs with a confidence score.
 *
 * All properties are nullable (REQ-LLM-4). The model may decline by returning
 * null on any field.
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace EntitySameAs {

  export const Schema = {
    '$id': 'urn:leadography:llm:entity-same-as',
    'additionalProperties': false,
    'properties': {
      'confidence': {
        'anyOf': [
          { 'maximum': 1, 'minimum': 0, 'type': 'number' },
          { 'type': 'null' }
        ]
      },
      'sameAs': {
        'anyOf': [
          { 'format': 'uri', 'type': 'string' },
          { 'type': 'null' }
        ]
      }
    },
    'required': ['confidence', 'sameAs'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
