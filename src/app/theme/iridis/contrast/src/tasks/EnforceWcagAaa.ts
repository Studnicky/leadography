import type {
  PaletteStateInterface,
  PipelineContextInterface,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../../core/src/index.ts';
import type { WcagPairResultInterfaceType } from '../types/Augmentation.ts';

import { contrastWcag21, ensureContrast } from '../../../core/src/index.ts';
import { wcagRequiredRatio } from '../data/wcagRequiredRatio.ts';

class EnforceWcagAaa implements TaskInterface {
  readonly 'name' = 'enforce:wcagAAA';

  readonly 'manifest': TaskManifestInterfaceType = {
    'description': 'Enforce WCAG 2.1 AAA contrast (7:1 normal text, 4.5:1 large/UI) on all role pairs.',
    'name':        'enforce:wcagAAA',
    'reads':       ['input.roles.contrastPairs', 'roles'],
    'writes':      ['roles', 'metadata[\'contrast:aaa\']']
  };

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    const pairs = state.input.roles?.contrastPairs ?? [];
    if (pairs.length === 0) {
      return;
    }

    const results: WcagPairResultInterfaceType[] = [];

    for (const pair of pairs) {
      const algo = pair.algorithm ?? 'wcag21';
      if (algo !== 'wcag21') {
        continue;
      }

      const fgRecord = state.roles[pair.foreground];
      const bgRecord = state.roles[pair.background];

      if (fgRecord === undefined || bgRecord === undefined) {
        ctx.logger.warn('EnforceWcagAaa', 'run', 'Role not found for pair', {
          'background': pair.background,
          'foreground': pair.foreground
        });
        continue;
      }

      const required = wcagRequiredRatio.apply('aaa', pair, state.roles);
      const before = contrastWcag21.apply(fgRecord, bgRecord);

      const currentFg = ensureContrast.apply(fgRecord, bgRecord, required, 'wcag21');
      const current   = contrastWcag21.apply(currentFg, bgRecord);

      if (current < required) {
        ctx.logger.warn('EnforceWcagAaa', 'run', 'Pair could not reach required ratio', {
          'achieved':   current,
          'background': pair.background,
          'foreground': pair.foreground,
          'required':   required
        });
      }

      state.roles[pair.foreground] = currentFg;

      results.push({
        'after':      current,
        'algorithm':  'wcag21',
        'background': pair.background,
        'before':     before,
        'foreground': pair.foreground,
        'pass':       current >= required,
        'required':   required
      });
    }

    state.metadata['contrast:aaa'] = { 'pairs': results };

    ctx.logger.debug('EnforceWcagAaa', 'run', 'Processed pairs', {
      'aaaMeta':   state.metadata['contrast:aaa'],
      'pairCount': results.length
    });
  }
}

export const enforceWcagAaa = new EnforceWcagAaa();
