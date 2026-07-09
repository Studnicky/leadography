import type {
  PaletteStateInterface,
  PipelineContextInterface,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../../core/src/index.ts';
import type { WcagPairResultInterfaceType } from '../types/Augmentation.ts';

import { contrastWcag21, ensureContrast } from '../../../core/src/index.ts';
import { wcagRequiredRatio } from '../data/wcagRequiredRatio.ts';

type WcagLevelType = 'aa' | 'aaa';

type WcagLevelConfigInterfaceType = Readonly<{
  'description': string;
  'loggerScope': string;
  'metadataKey': 'contrast:aa' | 'contrast:aaa';
  'taskName':    string;
}>;

const WCAG_LEVEL_CONFIG: Readonly<Record<WcagLevelType, WcagLevelConfigInterfaceType>> = {
  'aa': {
    'description': 'Enforce WCAG 2.1 AA contrast (4.5:1 normal text, 3:1 large/UI) on all role pairs.',
    'loggerScope': 'EnforceWcagAa',
    'metadataKey': 'contrast:aa',
    'taskName':    'enforce:wcagAA'
  },
  'aaa': {
    'description': 'Enforce WCAG 2.1 AAA contrast (7:1 normal text, 4.5:1 large/UI) on all role pairs.',
    'loggerScope': 'EnforceWcagAaa',
    'metadataKey': 'contrast:aaa',
    'taskName':    'enforce:wcagAAA'
  }
};

export class EnforceWcagLevel implements TaskInterface {
  private readonly level: WcagLevelType;

  private readonly config: WcagLevelConfigInterfaceType;

  readonly 'name': string;

  readonly 'manifest': TaskManifestInterfaceType;

  constructor(level: WcagLevelType) {
    const config = WCAG_LEVEL_CONFIG[level];

    this.level    = level;
    this.config   = config;
    this.name     = config.taskName;
    this.manifest = {
      'description': config.description,
      'name':        config.taskName,
      'reads':       ['input.roles.contrastPairs', 'roles'],
      'writes':      ['roles', `metadata['${config.metadataKey}']`]
    };
  }

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    const { loggerScope, metadataKey } = this.config;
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
        ctx.logger.warn(loggerScope, 'run', 'Role not found for pair', {
          'background': pair.background,
          'foreground': pair.foreground
        });
        continue;
      }

      const required = wcagRequiredRatio.apply(this.level, pair, state.roles);
      const before = contrastWcag21.apply(fgRecord, bgRecord);

      const currentFg = ensureContrast.apply(fgRecord, bgRecord, required, 'wcag21');
      const current   = contrastWcag21.apply(currentFg, bgRecord);

      if (current < required) {
        ctx.logger.warn(loggerScope, 'run', 'Pair could not reach required ratio', {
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

    state.metadata[metadataKey] = { 'pairs': results };

    if (this.level === 'aa') {
      ctx.logger.debug(loggerScope, 'run', 'Processed pairs', {
        'aaMeta':    state.metadata[metadataKey],
        'pairCount': results.length
      });
      return;
    }

    ctx.logger.debug(loggerScope, 'run', 'Processed pairs', {
      'aaaMeta':   state.metadata[metadataKey],
      'pairCount': results.length
    });
  }
}
