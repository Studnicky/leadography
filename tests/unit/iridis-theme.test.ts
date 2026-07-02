import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { iridisEngine }        from '../../src/app/theme/iridisEngine.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { buildPaletteArtifact } from '../../src/app/theme/BuildPaletteArtifact.js';
import type { ContrastReportEntryInterfaceType } from '../../src/app/theme/iridis/core/src/types/index.js';

describe('iridis-theme', () => {
  test('builds palette artifact from seed #7FE7D8 in dark mode', async () => {
    const state = await iridisEngine.run({
      colors:   ['#7FE7D8'],
      roles:    leadographyRoleSchema,
      contrast: { level: 'AAA' },
      metadata: { cssVarPrefix: '--' },
    });

    const artifact = buildPaletteArtifact(state);

    // (a) cssVars contains --background
    assert.ok(
      artifact.cssVars.includes('--background'),
      `Expected cssVars to contain '--background', got: ${artifact.cssVars.slice(0, 200)}`,
    );

    // (b) rgba['tier-poison-base'] is a 4-tuple of numbers in [0, 255]
    const poisonBase = artifact.rgba['tier-poison-base'];
    assert.ok(
      Array.isArray(poisonBase) && poisonBase.length === 4,
      `Expected rgba['tier-poison-base'] to be a 4-tuple, got: ${JSON.stringify(poisonBase)}`,
    );
    for (const channel of poisonBase) {
      assert.ok(
        typeof channel === 'number' && channel >= 0 && channel <= 255,
        `Expected channel in [0, 255], got: ${channel}`,
      );
    }

    // (c) core:contrastReport has foreground/background pair with ratio >= 7.0 (AAA)
    const report = state.metadata['core:contrastReport'];
    assert.ok(
      Array.isArray(report),
      `Expected core:contrastReport to be an array, got: ${typeof report}`,
    );

    const entries = report as ContrastReportEntryInterfaceType[];
    const fgBgPair = entries.find(
      (e) => e.foreground === 'foreground' && e.background === 'background',
    );
    assert.ok(
      fgBgPair !== undefined,
      'Expected core:contrastReport to contain a foreground/background pair',
    );
    assert.ok(
      fgBgPair.ratio >= 7.0,
      `Expected foreground/background contrast ratio >= 7.0, got: ${fgBgPair.ratio}`,
    );
  });
});
