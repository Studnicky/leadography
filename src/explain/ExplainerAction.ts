/**
 * ExplainerAction — LLM forced-output schema for a single dispatched action.
 *
 * The model returns an array of these after composing its reply. The mapper
 * in ExplainerActions converts them to AppEventType values.
 *
 * @module
 */

import type { FromSchema } from '../schemas/FromSchema.js';

export namespace ExplainerAction {

  export const Schema = {
    '$id': 'urn:leadography:explain:action',
    'additionalProperties': false,
    'description': 'A single UI action to dispatch in response to the user request. Fill only the fields relevant to the chosen kind; set others to null.',
    'examples': [
      {
        'kind': 'navigate',
        'mode': null,
        'pocketId': 'geo:us:ca:los-angeles',
        'preset': null
      },
      {
        'kind': 'insight',
        'mode': null,
        'pocketId': null,
        'preset': 'rotten-publishers'
      }
    ],
    'properties': {
      'kind': {
        'description': 'The action to perform. navigate: fly to and select a pocket on the map. select: select a pocket without flying to it. drilldown: open the record-level breakdown for a pocket. set-map-mode: switch the map between 2D and 3D. insight: run a named SPARQL insight preset.',
        'enum': ['navigate', 'select', 'drilldown', 'set-map-mode', 'insight'],
        'type': 'string'
      },
      'mode': {
        'anyOf': [
          { 'enum': ['2d', '3d'], 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'Map display mode. Required for the set-map-mode kind; null for all others.'
      },
      'pocketId': {
        'anyOf': [
          { 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The pocket identifier to select or navigate to. Required for navigate, select, and drilldown kinds; null for others.'
      },
      'preset': {
        'anyOf': [
          { 'type': 'string' },
          { 'type': 'null' }
        ],
        'description': 'The named insight preset id to run. Required for the insight kind; null for all others.'
      }
    },
    'required': ['kind', 'pocketId', 'preset', 'mode'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
