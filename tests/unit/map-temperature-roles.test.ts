/**
 * map-temperature-roles.test.ts — drives the real iridis engine end-to-end
 * to verify `map-land` always resolves to a warm hue and `map-ocean` always
 * resolves to a cool hue, regardless of which seeds are active, and that
 * schemas without these roles are left untouched.
 *
 * Run: npx tsx --test tests/unit/map-temperature-roles.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildPaletteArtifact } from '../../src/app/theme/BuildPaletteArtifact.js';
import { ColorSeed } from '../../src/app/theme/ColorSeed.js';
import { HueTemperature } from '../../src/app/theme/HueTemperature.js';
import { colorRecordFactory } from '../../src/app/theme/iridis/core/src/math/ColorRecordFactory.ts';
import type { RoleSchemaInterfaceType } from '../../src/app/theme/iridis/core/src/types/index.ts';
import { iridisEngine } from '../../src/app/theme/iridisEngine.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';

/** Circular hue distance in degrees, in [0, 180]. */
function hueDistance(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** Round-trips a resolved RGBA byte tuple back through OKLCH to read its hue. */
function resolvedHue(rgba: [number, number, number, number]): number {
  const [r, g, b] = rgba;
  return colorRecordFactory.fromRgb(r / 255, g / 255, b / 255).oklch.h;
}

async function resolveArtifact(seeds: readonly string[]) {
  const state = await iridisEngine.run({
    'colors':   [...seeds],
    'contrast': { 'level': 'AA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles':    leadographyRoleSchema
  });
  return buildPaletteArtifact(state);
}

/**
 * Asserts `resolvedHue` traces back to one of `activeHues` within
 * round-trip/gamut-clamp tolerance — the "never a foreign hue" guarantee.
 * Matches the 15deg tolerance the pre-existing yellow+teal test below uses
 * for the same round-trip reason.
 */
function assertTracesToActiveSeed(resolvedHue: number, activeHues: readonly number[], label: string): void {
  const distances = activeHues.map((h) => { return hueDistance(resolvedHue, h); });
  const minDistance = Math.min(...distances);
  assert.ok(
    minDistance < 15,
    `${label} hue ${resolvedHue.toFixed(1)} should trace to an active seed hue (closest active hue is ${minDistance.toFixed(1)}deg away): active hues [${activeHues.map((h) => { return h.toFixed(1); }).join(', ')}]`
  );
}

test('all-warm seed set (no temperature split): map-land and map-ocean both trace to active seed hues, not a foreign anchor', async () => {
  // Red, amber, yellow — all real ColorSeed.CANDIDATE_GRID entries, all warm.
  const seeds = ['#DB5C5C', '#E0B04A', '#DBDB5C'];
  const activeHues = seeds.map((s) => { return colorRecordFactory.fromHex(s).oklch.h; });
  const artifact = await resolveArtifact(seeds);

  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const landHue = resolvedHue(landRgba);
  const oceanHue = resolvedHue(oceanRgba);

  assertTracesToActiveSeed(landHue, activeHues, 'map-land');
  assertTracesToActiveSeed(oceanHue, activeHues, 'map-ocean');
  assert.ok(
    hueDistance(landHue, oceanHue) >= 30,
    `map-land (${landHue.toFixed(1)}) and map-ocean (${oceanHue.toFixed(1)}) should be distinguishable, got hue distance ${hueDistance(landHue, oceanHue).toFixed(1)}deg`
  );
});

test('all-cool seed set (no temperature split, the reported bug scenario): map-land and map-ocean both trace to active seed hues, not a foreign anchor', async () => {
  // Blue, green, violet — all real ColorSeed.CANDIDATE_GRID entries, all cool.
  const seeds = ['#5C7CDB', '#7CDB5C', '#BB5CDB'];
  const activeHues = seeds.map((s) => { return colorRecordFactory.fromHex(s).oklch.h; });
  const artifact = await resolveArtifact(seeds);

  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const landHue = resolvedHue(landRgba);
  const oceanHue = resolvedHue(oceanRgba);

  assertTracesToActiveSeed(landHue, activeHues, 'map-land');
  assertTracesToActiveSeed(oceanHue, activeHues, 'map-ocean');
  assert.ok(
    hueDistance(landHue, oceanHue) >= 30,
    `map-land (${landHue.toFixed(1)}) and map-ocean (${oceanHue.toFixed(1)}) should be distinguishable, got hue distance ${hueDistance(landHue, oceanHue).toFixed(1)}deg`
  );
});

test('single active seed: map-land and map-ocean both derive from that seed\'s hue via lightness/chroma variation, not a foreign hue', async () => {
  const seed = '#5C7CDB';
  const activeHue = colorRecordFactory.fromHex(seed).oklch.h;
  const artifact = await resolveArtifact([seed]);

  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const landHue = resolvedHue(landRgba);
  const oceanHue = resolvedHue(oceanRgba);

  assertTracesToActiveSeed(landHue, [activeHue], 'map-land');
  assertTracesToActiveSeed(oceanHue, [activeHue], 'map-ocean');
  assert.notDeepEqual(landRgba, oceanRgba, 'map-land and map-ocean should differ tonally even with only one active seed');
});

test('ColorSeed.DEFAULT_SEEDS (mixed real set): map-land warm, map-ocean cool', async () => {
  const artifact = await resolveArtifact(ColorSeed.DEFAULT_SEEDS);

  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const landHue = resolvedHue(landRgba);
  const oceanHue = resolvedHue(oceanRgba);

  assert.equal(HueTemperature.of(landHue), 'warm', `map-land hue ${landHue.toFixed(1)} should classify warm`);
  assert.equal(HueTemperature.of(oceanHue), 'cool', `map-ocean hue ${oceanHue.toFixed(1)} should classify cool`);
});

test('across all-warm / all-cool / mixed-default seed sets, map-land and map-ocean never read as the same color', async () => {
  const seedSets = [
    ['#DB5C5C', '#E0B04A', '#DBDB5C'],
    ['#5C7CDB', '#7CDB5C', '#BB5CDB'],
    ColorSeed.DEFAULT_SEEDS
  ];

  for (const seeds of seedSets) {
    const artifact = await resolveArtifact(seeds);
    const landRgba = artifact.rgba['map-land'];
    const oceanRgba = artifact.rgba['map-ocean'];
    assert.ok(landRgba !== undefined && oceanRgba !== undefined);

    const landHue = resolvedHue(landRgba);
    const oceanHue = resolvedHue(oceanRgba);
    const distance = hueDistance(landHue, oceanHue);

    assert.ok(
      distance >= 30,
      `seeds ${seeds.join(',')}: map-land (${landHue.toFixed(1)}) and map-ocean (${oceanHue.toFixed(1)}) should not read as the same color, got hue distance ${distance.toFixed(1)}deg`
    );
  }
});

test('yellow+teal (unambiguous single-candidate) seed set: map-land/map-ocean use the seeds\' own hues and stay chroma-visible, not an anchor fallback', async () => {
  // The exact reported bug seeds: #DBDB5C (true OKLCH yellow, h ~= 109) and
  // #7FE7D8 (teal, h ~= 184). Both are unambiguous single candidates of
  // their temperature — pickHue must never fall back to LAND_ANCHOR_HUE_DEG
  // /OCEAN_ANCHOR_HUE_DEG here, and the resolved chroma must stay high
  // enough that the hue survives sRGB gamut clamping as a visibly distinct
  // color rather than reading as near-black or an unrelated hue family.
  const yellowHue = colorRecordFactory.fromHex('#DBDB5C').oklch.h;
  const tealHue = colorRecordFactory.fromHex('#7FE7D8').oklch.h;

  const artifact = await resolveArtifact(['#DBDB5C', '#7FE7D8']);
  const landRgba = artifact.rgba['map-land'];
  const oceanRgba = artifact.rgba['map-ocean'];
  assert.ok(landRgba !== undefined, 'map-land should resolve');
  assert.ok(oceanRgba !== undefined, 'map-ocean should resolve');

  const [lr, lg, lb] = landRgba;
  const [or_, og, ob] = oceanRgba;
  const landOklch = colorRecordFactory.fromRgb(lr / 255, lg / 255, lb / 255).oklch;
  const oceanOklch = colorRecordFactory.fromRgb(or_ / 255, og / 255, ob / 255).oklch;

  assert.ok(
    hueDistance(landOklch.h, yellowHue) < 15,
    `map-land hue ${landOklch.h.toFixed(1)} should track the yellow seed's own hue (${yellowHue.toFixed(1)}), not an anchor fallback`
  );
  assert.ok(
    hueDistance(oceanOklch.h, tealHue) < 15,
    `map-ocean hue ${oceanOklch.h.toFixed(1)} should track the teal seed's own hue (${tealHue.toFixed(1)}), not an anchor fallback`
  );

  assert.ok(
    landOklch.c > 0.03,
    `map-land chroma ${landOklch.c.toFixed(3)} is too low to read as a distinct hue once rendered`
  );
  assert.ok(
    oceanOklch.c > 0.03,
    `map-ocean chroma ${oceanOklch.c.toFixed(3)} is too low to read as a distinct hue once rendered`
  );
});

test('schemas without map-land/map-ocean roles are left untouched (stamp is a no-op)', async () => {
  const chartOnlySchema: RoleSchemaInterfaceType = {
    'contrastPairs': [],
    'description': 'Chart-only schema fixture',
    'name': 'chart-only',
    'roles': [{ 'hueOffset': 0, 'intent': 'accent', 'name': 'chart-1', 'required': true }]
  };

  const state = await iridisEngine.run({
    'colors':   ['#7FE7D8'],
    'contrast': { 'level': 'AA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles':    chartOnlySchema
  });
  const artifact = buildPaletteArtifact(state);

  assert.equal(artifact.rgba['map-land'], undefined, 'map-land should not be injected');
  assert.equal(artifact.rgba['map-ocean'], undefined, 'map-ocean should not be injected');
});
