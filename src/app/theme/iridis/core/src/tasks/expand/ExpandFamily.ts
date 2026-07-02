import type {
  ColorRecordInterfaceType,
  FramingType,
  PaletteStateInterface,
  PipelineContextInterface,
  RoleDefinitionInterfaceType,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../types/index.ts';

import { clamp } from '../../math/Clamp.ts';
import { clamp01 } from '../../math/Clamp01.ts';
import { colorRecordFactory } from '../../math/ColorRecordFactory.ts';
import { roleLightnessRange } from '../../math/RoleLightnessRange.ts';

function rangeCenter(range: readonly [number, number]): number {
  return (range[0] + range[1]) / 2;
}

function deriveColor(
  source: ColorRecordInterfaceType,
  role: RoleDefinitionInterfaceType,
  framing: FramingType | undefined
): ColorRecordInterfaceType {
  const { c, h, l } = source.oklch;
  const lightnessRange = roleLightnessRange.apply(role.lightnessRange, framing);

  const targetL = lightnessRange !== undefined ? rangeCenter(lightnessRange) : l;
  const targetC = role.chromaRange !== undefined    ? rangeCenter(role.chromaRange)    : c;
  const targetH = role.hueOffset !== undefined
    ? ((h + role.hueOffset) % 360 + 360) % 360
    : h;

  return colorRecordFactory.fromOklch(
    clamp01.apply(targetL),
    clamp.apply(0, 0.5, targetC),
    targetH,
    { 'alpha': source.alpha }
  );
}

/**
 * Pipeline task that fills in roles declared with `derivedFrom` from
 * the assigned source role's color, applying the role's own
 * lightness/chroma centers (and `hueOffset` if set) as the OKLCH
 * coordinates. Already-assigned derived roles are left alone; explicit
 * input wins over family derivation.
 *
 * Runs after `resolve:roles` so base (non-derived) roles exist. A
 * `derivedFrom` chain may point at another derived role declared
 * anywhere in the schema's `roles` array — resolution repeats in
 * fixed-point passes over the still-unresolved roles until a pass makes
 * no further progress, so declaration order never matters (a role may
 * derive from a role declared later in the array, or several hops up
 * a chain). Any role whose chain never bottoms out at an assigned
 * source (a genuinely missing/typo'd `derivedFrom` target) is warned
 * about once, after the final pass, and left unresolved — a partially
 * rendered palette is more useful than a hard failure.
 */
class ExpandFamily implements TaskInterface {
  readonly 'name' = 'expand:family';

  readonly 'manifest': TaskManifestInterfaceType = {
    'description': 'Derives missing roles that have derivedFrom set, in fixed-point passes so multi-hop chains resolve regardless of declaration order. Applies OKLCH deltas from the source role. Never overwrites an already-assigned role.',
    'name':        'expand:family',
    'reads':       ['roles', 'input.roles'],
    'writes':      ['roles']
  };

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    if (state.input.roles === undefined) {
      ctx.logger.debug('ExpandFamily', 'run', 'No role schema; skipping');
      return;
    }

    let pending = state.input.roles.roles.filter((role) => {
      return role.derivedFrom !== undefined && role.derivedFrom !== '' && state.roles[role.name] === undefined;
    });

    const framing = state.runtime.framing;
    let progressed = true;
    while (pending.length > 0 && progressed) {
      progressed = false;
      const stillPending: RoleDefinitionInterfaceType[] = [];

      for (const role of pending) {
        const sourceColor = state.roles[role.derivedFrom!];

        if (sourceColor === undefined) {
          stillPending.push(role);
          continue;
        }

        state.roles[role.name] = deriveColor(sourceColor, role, framing);
        progressed = true;
        ctx.logger.debug('ExpandFamily', 'run', 'Derived role from source', {
          'derivedFrom': role.derivedFrom,
          'role':        role.name
        });
      }

      pending = stillPending;
    }

    for (const role of pending) {
      ctx.logger.warn('ExpandFamily', 'run', 'Role derivedFrom source never resolved', {
        'derivedFrom': role.derivedFrom,
        'role':        role.name
      });
    }
  }
}

/** Singleton instance registered as the `expand:family` pipeline task. */
export const expandFamily = new ExpandFamily();
