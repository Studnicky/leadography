/**
 * EnumMapping schema — LLM-structured output mapping raw enum values to
 * canonical members.
 *
 * Keys are distinct input values from the source; values are canonical enum
 * members or null when the model cannot resolve a mapping. An empty object is
 * a valid decline (REQ-LLM-4).
 *
 * @module
 */

import type { FromSchema } from '../../schemas/FromSchema.js';

export namespace EnumMapping {

  export const Schema = {
    '$id': 'urn:leadography:llm:enum-mapping',
    'additionalProperties': { 'anyOf': [{ 'type': 'string' }, { 'type': 'null' }] },
    'description': 'Fired when raw enum values from a source column cannot be deterministically mapped to canonical members. Each key is a distinct raw value from the source; return the canonical member string it should map to, or null if you cannot resolve a mapping for that value. Return an empty object if you cannot propose any mappings at all.',
    'examples': [
      {
        'Approved': 'approved',
        'Declined': 'rejected',
        'In Review': null
      },
      {}
    ],
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
