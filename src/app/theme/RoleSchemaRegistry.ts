/**
 * RoleSchemaRegistry — canonical role schema lookup for palette derivation.
 *
 * Theme variation is seed-driven. Runtime callers may still pass a schema id
 * carried by stored preferences or older events, but AppRuntime falls back to
 * `leadographyRoleSchema` for anything absent here.
 *
 * @module
 */

import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

import { leadographyRoleSchema } from './leadographyRoleSchema.js';

export const RoleSchemaRegistry: Readonly<Record<string, RoleSchemaInterfaceType>> = {
  'leadography': leadographyRoleSchema
};
