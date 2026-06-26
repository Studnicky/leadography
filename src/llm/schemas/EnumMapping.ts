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
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

}
