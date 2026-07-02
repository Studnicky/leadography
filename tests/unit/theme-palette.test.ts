/**
 * theme-palette.test.ts — drives the palette FSM path without DOM.
 *
 * Exercises:
 *   1. SET_THEME reducer → emits derivePalette effect, stores theme
 *   2. buildPaletteArtifact(iridisEngine.run(...)) → cssVars + rgba shape
 *   3. PALETTE_DERIVED reducer → stores palette, emits applyCssVars effect
 *
 * Run: npx tsx --test tests/unit/theme-palette.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildPaletteArtifact } from '../../src/app/theme/BuildPaletteArtifact.js';
import { iridisEngine } from '../../src/app/theme/iridisEngine.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';

const m = new AppMachine();

test('SET_THEME: stores theme and emits derivePalette effect', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, {
    'mode': 'dark',
    'schema': undefined,
    'seeds': ['#7FE7D8'],
    'type': 'SET_THEME'
  });
  assert.deepEqual(result.state.theme.seeds, ['#7FE7D8']);
  assert.equal(result.state.theme.mode, 'dark');
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'derivePalette');
  if (effect.variant !== 'derivePalette') { assert.fail('expected derivePalette'); }
  assert.deepEqual(effect.seeds, ['#7FE7D8']);
  assert.equal(effect.mode, 'dark');
});

test('iridisEngine.run + buildPaletteArtifact: produces cssVars with --background and rgba with tier-poison-base', async () => {
  const engineState = await iridisEngine.run({
    'colors': ['#7FE7D8'],
    'contrast': { 'level': 'AAA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles': leadographyRoleSchema
  });
  const artifact = buildPaletteArtifact(engineState);

  assert.ok(artifact.cssVars.includes('--background'), 'cssVars should contain --background');

  const tierPoison = artifact.rgba['tier-poison-base'];
  assert.ok(tierPoison !== undefined, 'rgba should have tier-poison-base');
  assert.equal(tierPoison.length, 4, 'tier-poison-base should be a 4-tuple');
  assert.ok(tierPoison.every((v) => typeof v === 'number' && v >= 0 && v <= 255), 'all channels should be 0-255');
});

test('PALETTE_DERIVED: stores palette and emits applyCssVars effect', async () => {
  const init = m.getInitialState();
  const engineState = await iridisEngine.run({
    'colors': ['#7FE7D8'],
    'contrast': { 'level': 'AAA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles': leadographyRoleSchema
  });
  const palette = buildPaletteArtifact(engineState);

  const result = m.reduce(init, { 'palette': palette, 'type': 'PALETTE_DERIVED' });
  assert.deepEqual(result.state.palette, palette);
  assert.equal(result.effects.length, 1);
  const effect = result.effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'applyCssVars');
  if (effect.variant !== 'applyCssVars') { assert.fail('expected applyCssVars'); }
  assert.ok(effect.css.includes('--background'), 'applyCssVars css should contain --background');
});
