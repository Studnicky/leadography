import type {
  ColorRecordInterfaceType,
  PaletteStateInterface,
  PipelineContextInterface,
  RoleDefinitionInterfaceType,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../types/index.ts';

import { clamp } from '../../math/Clamp.ts';
import { clamp01 } from '../../math/Clamp01.ts';
import { colorRecordFactory } from '../../math/ColorRecordFactory.ts';

function rangeCenter(range: readonly [number, number]): number {
  return (range[0] + range[1]) / 2;
}

function deriveColor(
  source: ColorRecordInterfaceType,
  role: RoleDefinitionInterfaceType
): ColorRecordInterfaceType {
  const { c, h, l } = source.oklch;

  const targetL = role.lightnessRange !== undefined ? rangeCenter(role.lightnessRange) : l;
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
 * Runs after `resolve:roles` so source roles exist; missing sources
 * are warned about and skipped rather than throwing, on the principle
 * that a partially-rendered palette is more useful than a hard failure.
 */
class ExpandFamily implements TaskInterface {
  readonly 'name' = 'expand:family';

  readonly 'manifest': TaskManifestInterfaceType = {
    'description': 'Derives missing roles that have derivedFrom set. Applies OKLCH deltas from the source role. Never overwrites an already-assigned role.',
    'name':        'expand:family',
    'reads':       ['roles', 'input.roles'],
    'writes':      ['roles']
  };

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    if (state.input.roles === undefined) {
      ctx.logger.debug('ExpandFamily', 'run', 'No role schema; skipping');
      return;
    }

    for (const role of state.input.roles.roles) {
      if (role.derivedFrom === undefined || role.derivedFrom === '') {
        continue;
      }

      if (state.roles[role.name] !== undefined) {
        ctx.logger.debug('ExpandFamily', 'run', 'Role already assigned; skipping', { 'role': role.name });
        continue;
      }

      const sourceColor = state.roles[role.derivedFrom];

      if (sourceColor === undefined) {
        ctx.logger.warn('ExpandFamily', 'run', 'Role derivedFrom source is not assigned', {
          'derivedFrom': role.derivedFrom,
          'role':        role.name
        });
        continue;
      }

      state.roles[role.name] = deriveColor(sourceColor, role);
      ctx.logger.debug('ExpandFamily', 'run', 'Derived role from source', {
        'derivedFrom': role.derivedFrom,
        'role':        role.name
      });
    }
  }
}

/** Singleton instance registered as the `expand:family` pipeline task. */
export const expandFamily = new ExpandFamily();
