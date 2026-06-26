/**
 * FromSchema — project-scoped type inference wrapper.
 *
 * Wraps `json-schema-to-ts`'s `FromSchema` with the project's full
 * `AllReferences` array pre-baked, so entity files write
 * `type Type = FromSchema<typeof Schema>` with one type parameter
 * while all `$ref` values resolve correctly at compile time.
 *
 * This is a type-only module. There is no runtime export.
 *
 * @module
 */

import type * as JSTS from 'json-schema-to-ts';

import type { AllReferences } from './AllReferences.js';

type FromSchema<TSchema extends JSTS.JSONSchema> = JSTS.FromSchema<TSchema, { 'references': typeof AllReferences }>;

export type { FromSchema };
