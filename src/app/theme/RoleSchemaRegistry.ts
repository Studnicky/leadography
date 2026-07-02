/**
 * RoleSchemaRegistry — maps a schema id (as carried on the SET_THEME event /
 * derivePalette effect) to the RoleSchema object the iridis engine derives
 * roles against.
 *
 * Every schema id carried on a SET_THEME event must resolve here. The
 * consumer (AppRuntime.ts) falls back to leadographyRoleSchema for any id
 * that doesn't resolve.
 *
 * Non-canonical schemas (everything but `leadography`) are pre-merged with
 * `leadographyRoleSchema` as a fallback: a schema only needs to declare the
 * roles it wants to differentiate (accent/primary hue, chart-* family), and
 * every role it omits (chrome, surface/text depth aliases, sidebar, tier
 * anchors, map/heat ramps) is inherited from the canonical schema unchanged.
 * This keeps new hue taxonomies compact instead of forcing every schema to
 * re-enumerate all ~50 roles.
 *
 * @module
 */

import type { RoleSchemaInterfaceType } from './iridis/core/src/types/index.ts';

import { leadographyRoleSchema } from './leadographyRoleSchema.js';
import { spectrumRoleSchema } from './spectrumRoleSchema.js';
import { vividRoleSchema } from './vividRoleSchema.js';

class RoleSchemaFallback {
  /**
   * Returns `schema` with any role declared in `fallback` but not in
   * `schema` appended (by name) to its own role list, and any contrast pair
   * declared in `fallback` but not in `schema` (keyed by foreground+
   * background, since one foreground role can carry several pairs against
   * different backgrounds) appended to its own pair list. `schema`'s own
   * roles/pairs always win; a fallback entry is only added when `schema`
   * doesn't already declare that exact name/pair. Without this, a schema
   * that only overrides `primary`/`accent` (e.g. vivid, spectrum) would
   * silently drop every other AAA enforcement pair leadography declares
   * (background/foreground, muted-foreground, card, popover, sidebar,
   * tier/severity) instead of inheriting them. Declaration order within
   * the merged lists doesn't matter — ExpandFamily resolves `derivedFrom`
   * chains in fixed-point passes regardless of order, and EnforceContrast
   * only requires background-family pairs to precede lighter ones within
   * the SAME foreground role, which the leadography schema's own ordering
   * already satisfies.
   */
  static merge(
    schema: RoleSchemaInterfaceType,
    fallback: RoleSchemaInterfaceType
  ): RoleSchemaInterfaceType {
    const declaredRoles = new Set(schema.roles.map((role) => { const result = role.name; return result; }));
    const inheritedRoles = fallback.roles.filter((role) => { const result = !declaredRoles.has(role.name); return result; });

    const declaredPairs = new Set(
      (schema.contrastPairs ?? []).map((pair) => { const result = `${pair.foreground}|${pair.background}`; return result; })
    );
    const inheritedPairs = (fallback.contrastPairs ?? []).filter((pair) => {
      const result = !declaredPairs.has(`${pair.foreground}|${pair.background}`);
      return result;
    });

    return {
      ...schema,
      'contrastPairs': [...(schema.contrastPairs ?? []), ...inheritedPairs],
      'roles': [...schema.roles, ...inheritedRoles]
    };
  }
}

export const RoleSchemaRegistry: Readonly<Record<string, RoleSchemaInterfaceType>> = {
  'leadography': leadographyRoleSchema,
  'spectrum': RoleSchemaFallback.merge(spectrumRoleSchema, leadographyRoleSchema),
  'vivid': RoleSchemaFallback.merge(vividRoleSchema, leadographyRoleSchema)
};
