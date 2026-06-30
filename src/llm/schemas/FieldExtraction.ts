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
    'description': 'Fired when typed field values must be extracted from unstructured source text and deterministic parsing has failed. Return the original source text verbatim and a map of extracted field names to their typed values. Return null for the fields map if no fields can be extracted, and null for sourceText if no text was provided.',
    'examples': [
      {
        'fields': { 'amount': 42.5, 'name': 'Alice', 'verified': true },
        'sourceText': 'Alice spent $42.50 and was verified'
      },
      {
        'fields': null,
        'sourceText': null
      }
    ],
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
        ],
        'description': 'A map of field names to their extracted values. Values may be string, number, boolean, or null when a specific field cannot be extracted. Return null for this property if no fields can be extracted at all.'
      },
      'sourceText': {
        'anyOf': [{ 'type': 'string' }, { 'type': 'null' }],
        'description': 'The original unstructured source text passed for extraction, returned verbatim. Return null if no source text was provided.'
      }
    },
    'required': ['fields', 'sourceText'],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
