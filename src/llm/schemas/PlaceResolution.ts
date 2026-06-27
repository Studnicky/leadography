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
    'description': 'Fired when an ambiguous place reference cannot be resolved deterministically. Normalise the input to a city, region, and country triple. Return null for any geo field you cannot resolve with confidence. Country must be an ISO-3166-1 alpha-2 code when provided.',
    'examples': [
      {
        'city': 'Austin',
        'country': 'US',
        'region': 'Texas'
      },
      {
        'city': null,
        'country': null,
        'region': null
      }
    ],
    'properties': {
      'city': {
        'anyOf': [{ 'type': 'string' }, { 'type': 'null' }],
        'description': 'The resolved city name in plain text. Return null if the city is ambiguous or cannot be determined.'
      },
      'country': {
        'anyOf': [
          { 'pattern': '^[A-Za-z]{2}$', 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The resolved country as an ISO-3166-1 alpha-2 code (e.g. "US", "GB"). Return null if the country cannot be determined.'
      },
      'region': {
        'anyOf': [{ 'type': 'string' }, { 'type': 'null' }],
        'description': 'The resolved state, province, or administrative region in plain text. Return null if the region is ambiguous or cannot be determined.'
      }
    },
    'required': ['city', 'country', 'region'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
