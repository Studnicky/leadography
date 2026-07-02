/**
 * RoleSchemaRegistry — maps a schema id (as carried on the SET_THEME event /
 * derivePalette effect) to the RoleSchema object the iridis engine derives
 * roles against.
 *
 * Every PalettePresets entry's `schema` field must resolve here. The consumer
 * (AppRuntime.ts) falls back to leadographyRoleSchema for any id that doesn't
 * resolve.
 *
 * @module
 */

import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

import { leadographyRoleSchema } from './leadographyRoleSchema.js';

export const RoleSchemaRegistry: Readonly<Record<string, RoleSchemaInterfaceType>> = {
  'leadography': leadographyRoleSchema
};
