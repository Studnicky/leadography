/**
 * ColorSeed — domain logic behind the multi-seed theme picker: the app's
 * default seed set, hex validation, add/remove/replace bounds (4-8 seeds),
 * and persisted-preference migration.
 *
 * Kept free of React/DOM so it can be unit-tested directly. `ColorSeedPicker`
 * is the UI consumer; `ThemePreference` uses `topUp` to normalize whatever
 * shape is in storage.
 *
 * @module
 */

const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

/** Domain object for the theme picker's seed-color logic. */
export class ColorSeed {
  /** Fewest seeds the picker (and the derived palette) may hold. */
  static readonly MIN_SEEDS = 4;

  /** Most seeds the picker (and the derived palette) may hold. */
  static readonly MAX_SEEDS = 8;

  /**
   * The app's default seed set — five colors spread across the hue wheel so
   * iridis's nearest-seed role assignment has real material to work with.
   * The first entry ('#7FE7D8') is the startup default, preserving today's
   * look for anyone with no persisted theme preference; the rest reuse the
   * former curated preset seeds (ocean/amber/berry/violet), already vetted
   * against the leadography role schema for AAA contrast and hue spread.
   */
  static readonly DEFAULT_SEEDS: readonly [string, string, string, string, string] = [
    '#7FE7D8', // teal — startup default
    '#9B6FE0', // violet
    '#E0B04A', // amber
    '#D45BA0', // rose
    '#4FA8E0'  // blue
  ];

  /** True when `value` is a well-formed '#rrggbb' hex color — the shape every seed and the theme pipeline expect. */
  static isValidHex(value: string): boolean {
    const result = HEX_PATTERN.test(value);
    return result;
  }

  /** True when `seeds` has room for one more entry before hitting MAX_SEEDS. */
  static canAdd(seeds: readonly string[]): boolean {
    const result = seeds.length < ColorSeed.MAX_SEEDS;
    return result;
  }

  /** True when one entry can be removed from `seeds` without dropping below MIN_SEEDS. */
  static canRemove(seeds: readonly string[]): boolean {
    const result = seeds.length > ColorSeed.MIN_SEEDS;
    return result;
  }

  /**
   * `seeds` plus one more entry — the first DEFAULT_SEEDS color not already
   * present, or DEFAULT_SEEDS[0] if every default is already in use. Caller
   * must check `canAdd` first; this does not enforce MAX_SEEDS itself.
   */
  static added(seeds: readonly string[]): readonly string[] {
    const next = ColorSeed.DEFAULT_SEEDS.find((color) => { return !seeds.includes(color); }) ?? ColorSeed.DEFAULT_SEEDS[0];
    return [...seeds, next];
  }

  /**
   * `seeds` with the entry at `index` removed. Caller must check `canRemove`
   * first; this does not enforce MIN_SEEDS itself.
   */
  static removed(seeds: readonly string[], index: number): readonly string[] {
    const result = seeds.filter((_, i) => { return i !== index; });
    return result;
  }

  /** `seeds` with the entry at `index` replaced by `value`. */
  static replaced(seeds: readonly string[], index: number, value: string): readonly string[] {
    const result = seeds.map((seed, i) => { return i === index ? value : seed; });
    return result;
  }

  /**
   * Normalizes a persisted seeds list to at least MIN_SEEDS entries, keeping
   * every seed already in `seeds` and topping up from DEFAULT_SEEDS (skipping
   * any default already present) until the minimum is met. Handles both the
   * legacy single-seed shape (call with a one-element array) and a seeds
   * array shortened by a prior edit.
   */
  static topUp(seeds: readonly string[]): readonly string[] {
    if (seeds.length >= ColorSeed.MIN_SEEDS) { return seeds; }
    const result = [...seeds];
    for (const fallback of ColorSeed.DEFAULT_SEEDS) {
      if (result.length >= ColorSeed.MIN_SEEDS) { break; }
      if (!result.includes(fallback)) { result.push(fallback); }
    }
    let i = 0;
    while (result.length < ColorSeed.MIN_SEEDS) {
      const fallback = ColorSeed.DEFAULT_SEEDS[i % ColorSeed.DEFAULT_SEEDS.length] ?? ColorSeed.DEFAULT_SEEDS[0];
      result.push(fallback);
      i += 1;
    }
    return result;
  }
}
