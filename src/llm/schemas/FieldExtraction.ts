/**
 * FieldExtraction schema — LLM-structured output extracting typed field values
 * from unstructured source text.
 *
 * All top-level properties are nullable (REQ-LLM-4). The fields map accepts
 * string, number, boolean, or null values for individual extracted fields.
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace FieldExtraction {

  export const Schema = {
    '$id': 'urn:leadography:llm:field-extraction',
    'additionalProperties': false,
    'properties': {
      'fields': {
        'anyOf': [
          {
            'additionalProperties': {
              'anyOf': [
                { 'type': 'string' },
                { 'type': 'number' },
                { 'type': 'boolean' },
                { 'type': 'null' }
              ]
            },
            'type': 'object'
          },
          { 'type': 'null' }
        ]
      },
      'sourceText': { 'anyOf': [{ 'type': 'string' }, { 'type': 'null' }] }
    },
    'required': ['fields', 'sourceText'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
