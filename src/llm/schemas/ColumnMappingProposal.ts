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
    'description': 'Fired when deterministic predicate mapping for a source column fails or confidence is too low. For each supplied column name, propose the best-fit ontology predicate IRI. Return an empty array if you cannot propose any mappings. Return null confidence or null predicateIRI on any item you cannot resolve.',
    'examples': [
      [
        { 'column': 'campaign_date', 'confidence': 0.91, 'predicateIRI': 'https://ontology.leadography.io/ns/date' },
        { 'column': 'spend_usd', 'confidence': 0.88, 'predicateIRI': 'https://ontology.leadography.io/ns/amount' },
        { 'column': 'unknown_col', 'confidence': null, 'predicateIRI': null }
      ],
      []
    ],
    'items': {
      'additionalProperties': false,
      'properties': {
        'column': {
          'description': 'The source column name exactly as it appears in the input data.',
          'type': 'string'
        },
        'confidence': {
          'anyOf': [
            { 'maximum': 1, 'minimum': 0, 'type': 'number' },
            { 'type': 'null' }
          ],
          'description': 'Your confidence in this mapping as a score between 0 and 1. Return null if you cannot estimate confidence for this column.'
        },
        'predicateIRI': {
          'anyOf': [
            { 'format': 'uri', 'type': 'string' },
            { 'type': 'null' }
          ],
          'description': 'The ontology predicate IRI that best represents this column. Must be a valid URI. Return null if no suitable predicate can be determined.'
        }
      },
      'required': ['column', 'confidence', 'predicateIRI'],
      'type': 'object'
    },
    'type': 'array'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
