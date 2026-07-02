/**
 * AllReferences — combined primitive + block schema array for FromSchema.
 *
 * Pass `typeof AllReferences` as the `references` parameter when deriving
 * entity `Type` via `FromSchema<typeof Schema, { references: typeof AllReferences }>`.
 * This resolves every `$ref` used in block and entity schemas at compile time.
 *
 * NOTE: intentionally NOT `as const` — `json-schema-to-ts`'s `FromSchema`
 * `references` option requires a mutable array (`JSONSchemaReference[]`).
 * The element types are still precise because `AllPrimitives` and `AllBlocks`
 * are themselves `as const` tuples.
 *
 * @module
 */

import { AllPrimitives } from './AllPrimitives.js';
import { AllBlocks } from './blocks.js';

export const AllReferences = [...AllPrimitives, ...AllBlocks];
