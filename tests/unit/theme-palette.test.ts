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
import { HueTemperature } from '../../src/app/theme/HueTemperature.js';
import { colorRecordFactory } from '../../src/app/theme/iridis/core/src/math/ColorRecordFactory.ts';
import { iridisEngine } from '../../src/app/theme/iridisEngine.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';

const m = new AppMachine();

/** `#rrggbb` from an RGBA byte tuple, matching the lowercase, alpha-omitted format iridis emits into `cssVars`. */
function hexOfRgba(rgba: readonly [number, number, number, number]): string {
  return `#${rgba.slice(0, 3).map((v) => { return v.toString(16).padStart(2, '0'); }).join('')}`;
}

/** Reads the first hex-valued declaration of `varName` out of a `cssVars` stylesheet string. */
function hexDeclaredFor(cssVars: string, varName: string): string | undefined {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const match = cssVars.match(new RegExp(`${escaped}\\s*:\\s*(#[0-9a-fA-F]{3,8})\\s*;`, 'u'));
  return match?.[1];
}

/** Reads the `color(display-p3 r g b)` declaration of `varName`, if any, out of a `cssVars` stylesheet string. */
function p3DeclaredFor(cssVars: string, varName: string): { b: number; g: number; r: number; } | undefined {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const match = cssVars.match(new RegExp(`${escaped}\\s*:\\s*color\\(display-p3 ([\\d.]+) ([\\d.]+) ([\\d.]+)\\)\\s*;`, 'u'));
  if (match === null) { return undefined; }
  return { 'b': Number(match[3]), 'g': Number(match[2]), 'r': Number(match[1]) };
}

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

test('CLEARED preserves the already-resolved palette instead of nulling it back out', async () => {
  const init = m.getInitialState();
  const engineState = await iridisEngine.run({
    'colors': ['#7FE7D8'],
    'contrast': { 'level': 'AAA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles': leadographyRoleSchema
  });
  const palette = buildPaletteArtifact(engineState);

  const withPalette = m.reduce(init, { 'palette': palette, 'type': 'PALETTE_DERIVED' }).state;
  assert.deepEqual(withPalette.palette, palette);

  const cleared = m.reduce(withPalette, { 'type': 'CLEARED' }).state;
  assert.deepEqual(cleared.palette, palette, 'palette must survive a Clear Data action — it is derived from theme, which CLEARED also preserves');
});

test('regression: warm+cool seed pair — map-land/map-ocean agree between rgba and cssVars, land warm, ocean cool', async () => {
  // #DBDB5C (yellow, hue~60deg, warm) + #7FE7D8 (teal, hue~170deg, cool).
  const engineState = await iridisEngine.run({
    'colors':   ['#DBDB5C', '#7FE7D8'],
    'contrast': { 'level': 'AA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles':    leadographyRoleSchema
  });
  const artifact = buildPaletteArtifact(engineState);

  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const landHue = colorRecordFactory.fromRgb(landRgba[0] / 255, landRgba[1] / 255, landRgba[2] / 255).oklch.h;
  const oceanHue = colorRecordFactory.fromRgb(oceanRgba[0] / 255, oceanRgba[1] / 255, oceanRgba[2] / 255).oklch.h;
  assert.equal(HueTemperature.of(landHue), 'warm', `map-land rgba hue ${landHue.toFixed(1)} should classify warm`);
  assert.equal(HueTemperature.of(oceanHue), 'cool', `map-ocean rgba hue ${oceanHue.toFixed(1)} should classify cool`);

  const landVarName = artifact.map['map-land'];
  const oceanVarName = artifact.map['map-ocean'];
  assert.ok(landVarName !== undefined, 'map-land should have a css var name');
  assert.ok(oceanVarName !== undefined, 'map-ocean should have a css var name');

  const landHexInCss = hexDeclaredFor(artifact.cssVars, landVarName);
  const oceanHexInCss = hexDeclaredFor(artifact.cssVars, oceanVarName);

  assert.equal(
    landHexInCss, hexOfRgba(landRgba),
    `cssVars ${landVarName} (${landHexInCss ?? 'missing'}) must match the stamped rgba (${hexOfRgba(landRgba)})`
  );
  assert.equal(
    oceanHexInCss, hexOfRgba(oceanRgba),
    `cssVars ${oceanVarName} (${oceanHexInCss ?? 'missing'}) must match the stamped rgba (${hexOfRgba(oceanRgba)})`
  );

  // Regression: for this exact seed pair, map-land's stamped OKLCH is
  // in-gamut (no wide-gamut override should survive the patch) while
  // map-ocean's is out-of-gamut (a P3 override IS emitted) — and that
  // override must describe ocean's own teal identity (red the smallest
  // channel), not a stale pre-stamp value left over from a different role.
  const landP3 = p3DeclaredFor(artifact.cssVars, landVarName);
  const oceanP3 = p3DeclaredFor(artifact.cssVars, oceanVarName);
  assert.equal(landP3, undefined, `map-land's stamped color is in-gamut sRGB; no display-p3 override should remain, got ${JSON.stringify(landP3)}`);
  assert.ok(oceanP3 !== undefined, 'map-ocean\'s stamped color is out-of-gamut sRGB; a display-p3 override should be present');
  assert.ok(
    oceanP3.r < oceanP3.g && oceanP3.r < oceanP3.b,
    `map-ocean's display-p3 override ${JSON.stringify(oceanP3)} should read teal (red the smallest channel), not a swapped/stale warm value`
  );
});
