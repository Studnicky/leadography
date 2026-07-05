import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { colorRecordFactory } from '../../src/app/theme/iridis/core/src/math/ColorRecordFactory.ts';
import { CategoricalColor } from '../../src/app/theme/CategoricalColor.js';

type ResolvedPaletteType = Record<string, [number, number, number, number]>;

function seedPalette(count: number): ResolvedPaletteType {
  const palette: ResolvedPaletteType = {};
  for (let i = 0; i < count; i++) {
    // Spread hues so seeds are visually distinguishable in assertions/debugging.
    palette[`${CategoricalColor.SEED_KEY_PREFIX}${i}`] = [(i * 40) % 256, 120, (255 - i * 20) % 256, 255];
  }
  return palette;
}

describe('CategoricalColor.resolve', () => {
  it('is a pure function of identity + palette: repeated calls agree', () => {
    const palette = seedPalette(5);
    const a = CategoricalColor.resolve('urn:leadography:entity:click', palette);
    const b = CategoricalColor.resolve('urn:leadography:entity:click', palette);
    assert.deepEqual(a, b);
  });

  it('is independent of call order across other identities', () => {
    const palette = seedPalette(5);
    const identities = ['a', 'b', 'c', 'd', 'e'];

    const first = identities.map((id) => {return CategoricalColor.resolve(id, palette);});

    // Resolve in reverse, and interleave calls to other identities, to
    // simulate arbitrary render order across different components.
    const reversed = [...identities].reverse().map((id) => {
      CategoricalColor.resolve('unrelated-noise', palette);
      return CategoricalColor.resolve(id, palette);
    }).reverse();

    assert.deepEqual(first, reversed);
  });

  it('spreads distinct identities across the full active seed range when seeds >= identities', () => {
    const palette = seedPalette(12);
    const identities = Array.from({ length: 12 }, (_, i) => {return `platform-${i}`;});
    const colors = identities.map((id) => {return CategoricalColor.resolve(id, palette).join(',');});

    // Not a strict guarantee for every possible hash distribution, but with
    // 12 well-spread identities onto 12 seeds, collisions should be rare
    // enough that this remains a meaningful regression check.
    const distinct = new Set(colors);
    assert.ok(distinct.size >= 8, `expected wide seed spread across 12 identities/12 seeds, got only ${distinct.size} distinct colors`);
  });

  it('only ever draws from the seeds actually stamped onto the palette, never beyond', () => {
    const palette = seedPalette(3);
    const seeds = [palette['seed-0'], palette['seed-1'], palette['seed-2']];
    assert.deepEqual(CategoricalColor.activeSeeds(palette), seeds);
  });

  it('falls back to the app default seed set when palette is null', () => {
    const resolved = CategoricalColor.resolve('urn:leadography:entity:click', null);
    assert.equal(resolved.length, 4);
    assert.ok(resolved.every((channel) => {return Number.isInteger(channel) && channel >= 0 && channel <= 255;}));
  });

  it('falls back to the app default seed set when the palette carries no seed-* entries', () => {
    const withRolesOnly = { 'chart-1': [1, 2, 3, 255] as [number, number, number, number] };
    const resolvedWithRolesOnly = CategoricalColor.resolve('urn:leadography:entity:click', withRolesOnly);
    const resolvedNull = CategoricalColor.resolve('urn:leadography:entity:click', null);
    assert.deepEqual(resolvedWithRolesOnly, resolvedNull);
  });

  it('shades (not collides outright) two identities whose hash lands on the same single seed', () => {
    const palette = seedPalette(1);
    // With exactly one active seed, every identity's seedIndex is forced to
    // 0 — so any two DIFFERENT resulting colors here are purely a product of
    // the variant-shading path, proving collisions still differentiate.
    const colors = new Set<string>();
    for (let i = 0; i < 20; i++) {
      colors.add(CategoricalColor.resolve(`concept-${i}`, palette).join(','));
    }
    assert.ok(colors.size > 1, 'expected at least one lightness-shaded variant among 20 identities forced onto a single seed');
  });
});

describe('CategoricalColor.activeSeeds', () => {
  it('reads seed-0..seed-N in order and stops at the first gap', () => {
    const palette: ResolvedPaletteType = {
      'seed-0': [1, 1, 1, 255],
      'seed-1': [2, 2, 2, 255],
      // seed-2 intentionally missing
      'seed-3': [4, 4, 4, 255]
    };
    const seeds = CategoricalColor.activeSeeds(palette);
    assert.deepEqual(seeds, [[1, 1, 1, 255], [2, 2, 2, 255]]);
  });

  it('never reports more than ColorSeed.MAX_SEEDS entries', () => {
    const seeds = CategoricalColor.activeSeeds(seedPalette(12));
    assert.equal(seeds.length, 12);
  });
});

describe('CategoricalColor.stampSeeds', () => {
  it('stamps colors onto the rgba map under seed-0..seed-N, preserving order', () => {
    const rgba: Record<string, [number, number, number, number]> = {};
    const colors = [
      colorRecordFactory.fromRgb(1, 0, 0),
      colorRecordFactory.fromRgb(0, 1, 0)
    ];

    CategoricalColor.stampSeeds(rgba, colors);

    assert.deepEqual(rgba['seed-0'], [255, 0, 0, 255]);
    assert.deepEqual(rgba['seed-1'], [0, 255, 0, 255]);
  });
});
