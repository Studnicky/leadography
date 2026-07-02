import type {
  ColorHintsInterfaceType,
  ColorRecordInterfaceType,
  FramingType,
  PaletteStateInterface,
  PipelineContextInterface,
  RoleDefinitionInterfaceType,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../types/index.ts';

import { colorRecordFactory } from '../../math/ColorRecordFactory.ts';
import { roleLightnessRange } from '../../math/RoleLightnessRange.ts';

function rangeCenter(range: readonly [number, number]): number {
  return (range[0] + range[1]) / 2;
}

function clampToRange(value: number, range: readonly [number, number]): number {
  if (value < range[0]) {return range[0];}
  if (value > range[1]) {return range[1];}
  return value;
}

function distanceToRoleCenter(
  color: ColorRecordInterfaceType,
  role: RoleDefinitionInterfaceType,
  framing: FramingType | undefined
): number {
  const { c, h, l } = color.oklch;
  let distance = 0;

  const lightnessRange = roleLightnessRange.apply(role.lightnessRange, framing);
  if (lightnessRange !== undefined) {
    const target = rangeCenter(lightnessRange);
    distance += Math.abs(l - target) * 2;
  }

  if (role.chromaRange !== undefined) {
    const target = rangeCenter(role.chromaRange);
    distance += Math.abs(c - target);
  }

  if (role.hueOffset !== undefined) {
    const hueDiff = Math.abs(((h - role.hueOffset + 540) % 360) - 180);
    distance += (hueDiff / 360) * 0.5;
  }

  return distance;
}

/**
 * Adjusts a candidate color's OKLCH so it satisfies the role's
 * lightnessRange, chromaRange, and (if specified) absolute hueOffset
 * target. Already-conformant candidates are returned unchanged so the
 * common case is allocation-free, unless the role declares an `intent`
 * that the candidate's hints lack, in which case a new record is
 * allocated through the factory so `hints.intent` is propagated onto
 * the resolved record (the schema's intent is authoritative; see the
 * JSDoc on {@link RoleDefinitionInterfaceType.intent}).
 */
function nudgeIntoRole(
  candidate: ColorRecordInterfaceType,
  role: RoleDefinitionInterfaceType,
  framing: FramingType | undefined
): ColorRecordInterfaceType {
  const { c, h, l } = candidate.oklch;
  const lightnessRange = roleLightnessRange.apply(role.lightnessRange, framing);

  const targetL = lightnessRange !== undefined ? clampToRange(l, lightnessRange) : l;
  const targetC = role.chromaRange !== undefined    ? clampToRange(c, role.chromaRange)    : c;
  const targetH = role.hueOffset ?? h;

  const needsRangeNudge = targetL !== l || targetC !== c || targetH !== h;
  const needsIntent     = role.intent !== undefined && candidate.hints?.intent !== role.intent;

  if (!needsRangeNudge && !needsIntent) {
    return candidate;
  }

  const nextHints: ColorHintsInterfaceType | undefined = role.intent !== undefined
    ? { ...candidate.hints, 'intent': role.intent }
    : candidate.hints;

  return colorRecordFactory.fromOklch(
    targetL,
    targetC,
    targetH,
    { 'alpha': candidate.alpha, 'hints': nextHints, 'sourceFormat': candidate.sourceFormat }
  );
}

function synthesizeForRole(role: RoleDefinitionInterfaceType, framing: FramingType | undefined): ColorRecordInterfaceType {
  const lightnessRange = roleLightnessRange.apply(role.lightnessRange, framing);
  const l = lightnessRange !== undefined ? rangeCenter(lightnessRange) : 0.5;
  const c = role.chromaRange !== undefined    ? rangeCenter(role.chromaRange)    : 0;
  const h = role.hueOffset ?? 0;
  const hints: ColorHintsInterfaceType | undefined = role.intent !== undefined
    ? { 'intent': role.intent }
    : undefined;
  return colorRecordFactory.fromOklch(l, c, h, { 'alpha': 1, 'hints': hints, 'sourceFormat': 'oklch' });
}

/**
 * Pipeline task that assigns one `ColorRecord` to each non-derived
 * role in the schema. Resolution order:
 *   1. Hint match: a color carrying `hints.role === <name>` wins.
 *   2. No candidates available: `required` roles are synthesised
 *      from the role's own range centers.
 *   3. Closest by OKLCH distance to the range center.
 *
 * In all cases the assigned color is then nudged into the declared
 * `lightnessRange` / `chromaRange` (and exact `hueOffset` if set), so
 * required roles are guaranteed to satisfy their constraints. Roles
 * that had to be synthesised are recorded in
 * `state.metadata['core:rolesSynthesized']` for diagnostics.
 *
 * Roles with `derivedFrom` are deferred to {@link ExpandFamily} and
 * skipped here.
 */
class ResolveRoles implements TaskInterface {
  readonly 'name' = 'resolve:roles';

  readonly 'manifest': TaskManifestInterfaceType = {
    'description': 'Assigns colors to schema roles by hint match then OKLCH distance to range center, then nudges the assigned color into the role\'s declared ranges. Required roles are guaranteed populated and constraint-satisfying.',
    'name':        'resolve:roles',
    'reads':       ['colors', 'input.roles'],
    'writes':      ['roles', 'metadata']
  };

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    if (state.input.roles === undefined) {
      ctx.logger.debug('ResolveRoles', 'run', 'No role schema provided; skipping');
      return;
    }

    const schema = state.input.roles;
    const synthesized: string[] = [];
    const framing = state.runtime.framing;

    for (const role of schema.roles) {
      if (role.derivedFrom !== undefined && role.derivedFrom !== '') {
        continue;
      }

      // Hint match takes priority: explicit user intent.
      const hintMatch = state.colors.find((c) => {return c.hints?.role === role.name;});
      if (hintMatch !== undefined) {
        state.roles[role.name] = nudgeIntoRole(hintMatch, role, framing);
        ctx.logger.debug('ResolveRoles', 'run', 'Role assigned by hint match', { 'role': role.name });
        continue;
      }

      // No candidate colors at all: synthesize required roles from constraints.
      if (state.colors.length === 0) {
        if (role.required === true) {
          state.roles[role.name] = synthesizeForRole(role, framing);
          synthesized.push(role.name);
          ctx.logger.debug('ResolveRoles', 'run', 'Role synthesized from constraints; no input colors', {
            'role': role.name
          });
        }
        continue;
      }

      // Pick closest candidate by distance to constraint center.
      let best: ColorRecordInterfaceType | undefined;
      let bestDist = Infinity;
      for (const color of state.colors) {
        const dist = distanceToRoleCenter(color, role, framing);
        if (dist < bestDist) {
          bestDist = dist;
          best = color;
        }
      }

      // Nudge the candidate into the role's ranges so required roles are
      // guaranteed to satisfy lightnessRange, chromaRange, and hueOffset.
      if (best !== undefined) {
        state.roles[role.name] = nudgeIntoRole(best, role, framing);
        ctx.logger.debug('ResolveRoles', 'run', 'Role assigned by distance and nudged into range', {
          'distance': bestDist,
          'role':     role.name
        });
      } else if (role.required === true) {
        // Defensive: state.colors was non-empty above, so this only fires
        // if every distance computation produced Infinity. Synthesise to
        // honour the required contract.
        state.roles[role.name] = synthesizeForRole(role, framing);
        synthesized.push(role.name);
      }
    }

    if (synthesized.length > 0) {
      const existing = state.metadata['core:rolesSynthesized'];
      const prior: string[] = Array.isArray(existing) ? (existing as string[]) : [];
      state.metadata['core:rolesSynthesized'] = [...prior, ...synthesized];
    }
  }
}

/** Singleton instance registered as the `resolve:roles` pipeline task. */
export const resolveRoles = new ResolveRoles();
