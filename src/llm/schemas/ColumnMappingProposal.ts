/**
 * ColumnMappingProposal schema — LLM-structured output proposing predicate
 * mappings for each source column.
 *
 * The top-level type is array. An empty array is a valid decline (REQ-LLM-4).
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace ColumnMappingProposal {

  export const Schema = {
    '$id': 'urn:leadography:llm:column-mapping-proposal',
    'items': {
      'additionalProperties': false,
      'properties': {
        'column': { 'type': 'string' },
        'confidence': {
          'anyOf': [
            { 'maximum': 1, 'minimum': 0, 'type': 'number' },
            { 'type': 'null' }
          ]
        },
        'predicateIRI': {
          'anyOf': [
            { 'format': 'uri', 'type': 'string' },
            { 'type': 'null' }
          ]
        }
      },
      'required': ['column', 'confidence', 'predicateIRI'],
      'type': 'object'
    },
    'type': 'array'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
