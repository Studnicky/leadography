/**
 * ExplainerReply — LLM forced-output schema for the compose step.
 *
 * The final structured response from the explainer LLM: a natural-language
 * reply plus zero or more UI actions to dispatch to the app state machine.
 *
 * @module
 */

import { ExplainerAction } from './ExplainerAction.js';

export namespace ExplainerReply {

  export const Schema = {
    '$id': 'urn:leadography:explain:reply',
    'additionalProperties': false,
    'description': 'The composed explainer reply. Provide a concise natural-language answer and any UI actions the app should dispatch to reflect the answer.',
    'examples': [
      {
        'actions': [
          {
            'kind': 'navigate',
            'mode': null,
            'pocketId': 'geo:us:ca:los-angeles',
            'preset': null
          }
        ],
        'text': 'Los Angeles is rated Tier 1 because its quality score of 0.91 exceeds the 0.85 threshold, driven by high viewability and low fraud signals.'
      },
      {
        'actions': [],
        'text': 'There are 12 active pockets across 4 tiers. The top scorer is geo:us:tx:austin at 0.95.'
      }
    ],
    'properties': {
      'actions': {
        'description': 'Zero or more UI actions to dispatch after presenting the text reply. Each action maps to one or more AppEvent values.',
        'items': ExplainerAction.Schema,
        'type': 'array'
      },
      'text': {
        'description': 'The natural-language reply to display to the user. Be concise and cite specific metrics when available.',
        'type': 'string'
      }
    },
    'required': ['text', 'actions'],
    'type': 'object'
  } as const;

  export type Type = {
    'actions': ExplainerAction.Type[];
    'text': string;
  };

}
