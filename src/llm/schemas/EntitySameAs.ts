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
    'description': 'Fired when two entity references may denote the same real-world entity and deterministic matching has failed. Return the canonical URI that both entities resolve to (owl:sameAs target) and your confidence that they are the same entity. Return null on either field if you cannot determine a match.',
    'examples': [
      {
        'confidence': 0.87,
        'sameAs': 'https://example.org/entities/acme-corp'
      },
      {
        'confidence': null,
        'sameAs': null
      }
    ],
    'properties': {
      'confidence': {
        'anyOf': [
          { 'maximum': 1, 'minimum': 0, 'type': 'number' },
          { 'type': 'null' }
        ],
        'description': 'Your confidence that the two entities are the same, as a score between 0 and 1. Return null if you cannot estimate confidence.'
      },
      'sameAs': {
        'anyOf': [
          { 'format': 'uri', 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The canonical URI (owl:sameAs target) that both entities resolve to. Must be a valid URI. Return null if you cannot determine a matching canonical entity.'
      }
    },
    'required': ['confidence', 'sameAs'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
