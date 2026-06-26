/**
 * PlaceResolution schema — LLM-structured output resolving an ambiguous place
 * reference to a normalised geo triple.
 *
 * All properties are nullable (REQ-LLM-4). Country is constrained to ISO-3166-1
 * alpha-2 when present.
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace PlaceResolution {

  export const Schema = {
    '$id': 'urn:leadography:llm:place-resolution',
    'additionalProperties': false,
    'properties': {
      'city': { 'anyOf': [{ 'type': 'string' }, { 'type': 'null' }] },
      'country': {
        'anyOf': [
          { 'pattern': '^[A-Za-z]{2}$', 'type': 'string' },
          { 'type': 'null' }
        ]
      },
      'region': { 'anyOf': [{ 'type': 'string' }, { 'type': 'null' }] }
    },
    'required': ['city', 'country', 'region'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
