/**
 * ColorSeed — domain logic behind the hex-grid theme picker: the fixed
 * 19-dot candidate palette (with its hex-ring layout coordinates), the app's
 * default selection, hex validation, set-toggle selection with FIFO eviction
 * (1-12 seeds), and persisted-preference migration.
 *
 * Kept free of React/DOM so it can be unit-tested directly. `ColorSeedPicker`
 * is the UI consumer — it renders one dot per `CANDIDATE_GRID` entry plus a
 * trailing dot for any persisted seed the grid doesn't cover, and calls
 * `toggled` on every click. `ThemePreference` uses `topUp` to normalize
 * whatever shape is in storage.
 *
 * @module
 */

const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

/** One candidate dot: its color and its position in the hex-ring layout, as axial (q, r) coordinates around a shared center. */
type HexGridSlotType = {
  readonly 'hex': string;
  readonly 'q': number;
  readonly 'r': number;
};

function _sameHex(a: string, b: string): boolean {
  const result = a.toLowerCase() === b.toLowerCase();
  return result;
}

/** Domain object for the theme picker's hex-grid selection logic. */
export class ColorSeed {
  /** Fewest seeds the picker (and the derived palette) may hold. */
  static readonly MIN_SEEDS = 1;

  /** Most seeds the picker (and the derived palette) may hold. */
  static readonly MAX_SEEDS = 12;

  /**
   * The app's default seed set — five colors spread across the hue wheel so
   * iridis's nearest-seed role assignment has real material to work with.
   * Every entry is also a `CANDIDATE_GRID` dot, so the default selection
   * always renders as filled-in dots. The first entry ('#7FE7D8') is the
   * startup default and sits at the grid's center.
   */
  static readonly DEFAULT_SEEDS: readonly [string, string, string, string, string] = [
    '#7FE7D8', // teal — startup default, grid center
    '#9B6FE0', // violet
    '#E0B04A', // amber
    '#D45BA0', // rose
    '#4FA8E0'  // blue
  ];

  /**
   * The fixed 19-dot candidate palette: one center dot plus a 6-dot inner
   * ring plus a 12-dot outer ring (the 1+6+12 hex-packing of every point
   * within axial hex-distance 2 of the center), 19 = 3*2*(2+1)+1. `(q, r)`
   * are axial hex coordinates; `ColorSeedPicker` converts them to pixels via
   * the standard flat-top formula `x = 1.5*q, y = sqrt(3)*(q/2 + r)`.
   *
   * Colors are 19 hues spaced evenly around the wheel (360/19 apart, all at
   * the same saturation/lightness) with the 5 `DEFAULT_SEEDS` swapped in at
   * their nearest hue slot — the center holds the teal default, and walking
   * outward ring-by-ring in angular order the hue advances monotonically,
   * so the grid reads as a color wheel wrapped onto a hexagon.
   */
  static readonly CANDIDATE_GRID: readonly HexGridSlotType[] = [
    { 'hex': '#7FE7D8', 'q': 0, 'r': 0 },
    { 'hex': '#DB5C5C', 'q': 1, 'r': 0 },
    { 'hex': '#DB845C', 'q': 0, 'r': 1 },
    { 'hex': '#E0B04A', 'q': -1, 'r': 1 },
    { 'hex': '#DBD45C', 'q': -1, 'r': 0 },
    { 'hex': '#BADB5C', 'q': 0, 'r': -1 },
    { 'hex': '#92DB5C', 'q': 1, 'r': -1 },
    { 'hex': '#69DB5C', 'q': 2, 'r': -1 },
    { 'hex': '#5CDB77', 'q': 2, 'r': 0 },
    { 'hex': '#5CDB9F', 'q': 1, 'r': 1 },
    { 'hex': '#5CC7DB', 'q': 0, 'r': 2 },
    { 'hex': '#4FA8E0', 'q': -1, 'r': 2 },
    { 'hex': '#5C77DB', 'q': -2, 'r': 2 },
    { 'hex': '#695CDB', 'q': -2, 'r': 1 },
    { 'hex': '#9B6FE0', 'q': -2, 'r': 0 },
    { 'hex': '#BA5CDB', 'q': -1, 'r': -1 },
    { 'hex': '#DB5CD4', 'q': 0, 'r': -2 },
    { 'hex': '#D45BA0', 'q': 1, 'r': -2 },
    { 'hex': '#DB5C84', 'q': 2, 'r': -2 }
  ];

  /** True when `value` is a well-formed '#rrggbb' hex color — the shape every seed and the theme pipeline expect. */
  static isValidHex(value: string): boolean {
    const result = HEX_PATTERN.test(value);
    return result;
  }

  /** True when `hex` (case-insensitive) matches one of the fixed `CANDIDATE_GRID` dots. */
  static isCandidate(hex: string): boolean {
    const result = ColorSeed.CANDIDATE_GRID.some((slot) => { const result = _sameHex(slot.hex, hex);
      return result; });
    return result;
  }

  /** True when `hex` (case-insensitive) is already present in `seeds`. */
  static isSelected(seeds: readonly string[], hex: string): boolean {
    const result = seeds.some((seed) => { const result = _sameHex(seed, hex);
      return result; });
    return result;
  }

  /**
   * Toggles `hex` in `seeds`, treating `seeds` itself as an oldest-first
   * FIFO queue (selection order does not matter to iridis, but the array
   * order is reused as the eviction queue so no separate state is needed):
   *
   * - `hex` already selected, and it is the last remaining seed: no-op,
   *   returns `seeds` unchanged (by reference, so callers can detect it) —
   *   the picker never drops below `MIN_SEEDS`.
   * - `hex` already selected, more than one seed present: deselects it.
   * - `hex` not selected, `seeds` already at `MAX_SEEDS`: evicts the oldest
   *   (index 0) and appends `hex`.
   * - `hex` not selected, otherwise: appends `hex`.
   */
  static toggled(seeds: readonly string[], hex: string): readonly string[] {
    if (ColorSeed.isSelected(seeds, hex)) {
      if (seeds.length <= ColorSeed.MIN_SEEDS) { return seeds; }
      return seeds.filter((seed) => { return !_sameHex(seed, hex); });
    }
    if (seeds.length >= ColorSeed.MAX_SEEDS) {
      return [...seeds.slice(1), hex];
    }
    return [...seeds, hex];
  }

  /**
   * Normalizes a persisted seeds list to at least `MIN_SEEDS` entry: an
   * empty stored list becomes a single default seed, and anything with one
   * or more entries already (1-12, per the picker's bounds) passes through
   * untouched. Handles the legacy single-seed shape too (call with a
   * one-element array — already at the minimum, so it passes through).
   */
  static topUp(seeds: readonly string[]): readonly string[] {
    if (seeds.length >= ColorSeed.MIN_SEEDS) { return seeds; }
    return [ColorSeed.DEFAULT_SEEDS[0]];
  }
}
