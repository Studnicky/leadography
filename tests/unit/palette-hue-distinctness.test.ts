/**
 * palette-hue-distinctness.test.ts — F-X-39: no palette may read as
 * monochrome. Resolves each ColorSeed.DEFAULT_SEEDS entry through the real
 * derivation pipeline and asserts the resolved `chart-*` roles span a real
 * hue spread, not a single reseeded hue family.
 *
 * Run: npx tsx --test tests/unit/palette-hue-distinctness.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ColorSeed } from '../../src/app/theme/ColorSeed.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { iridisEngine } from '../../src/app/theme/iridisEngine.js';

/** Circular hue distance in degrees, in [0, 180]. */
function hueDistance(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

function maxPairwiseHueSpread(hues: number[]): number {
  let max = 0;
  for (let i = 0; i < hues.length; i += 1) {
    for (let j = i + 1; j < hues.length; j += 1) {
      const a = hues[i];
      const b = hues[j];
      assert.ok(a !== undefined && b !== undefined);
      max = Math.max(max, hueDistance(a, b));
    }
  }
  return max;
}

for (const seed of ColorSeed.DEFAULT_SEEDS) {
  test(`seed ${seed}: chart roles are not monochrome`, async () => {
    const schema = leadographyRoleSchema;
    const state = await iridisEngine.run({
      'colors':   [seed],
      'contrast': { 'level': 'AA' },
      'metadata': { 'cssVarPrefix': '--' },
      'roles':    schema
    });

    const chartRoleNames = schema.roles.map((r) => r.name).filter((n) => n.startsWith('chart-'));
    assert.ok(chartRoleNames.length >= 3, `leadography schema should declare at least 3 chart-* roles`);

    const hues = chartRoleNames.map((name) => {
      const record = state.roles[name];
      assert.ok(record !== undefined, `${seed}: chart role "${name}" should resolve`);
      return record.oklch.h;
    });

    const spread = maxPairwiseHueSpread(hues);
    assert.ok(
      spread >= 90,
      `${seed}: expected chart roles to span >= 90deg of hue, got max pairwise spread ${spread.toFixed(1)}deg (hues: ${hues.map((h) => h.toFixed(1)).join(', ')})`
    );
  });
}

test('leadography schema exposes enough chart roles for seed-driven categorical variation', () => {
  const leadographyChartCount = leadographyRoleSchema.roles.filter((r) => r.name.startsWith('chart-')).length;
  assert.ok(leadographyChartCount >= 5, `leadography should declare at least 5 chart roles, got ${leadographyChartCount}`);
});
