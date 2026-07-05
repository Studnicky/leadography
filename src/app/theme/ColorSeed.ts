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
   * The app's default seed set — exactly the six `CANDIDATE_GRID` dots at
   * hex-distance 1 from the center (the inner ring), giving iridis's
   * nearest-seed role assignment real material spread evenly around the
   * hue wheel. Every entry is also a `CANDIDATE_GRID` dot, so the default
   * selection always renders as filled-in dots. The center dot ('#7FE7D8')
   * is deliberately excluded from this set.
   */
  static readonly DEFAULT_SEEDS: readonly [string, string, string, string, string, string] = [
    '#E0B04A', // amber
    '#7CDB5C', // green
    '#5CDBBB', // teal-green
    '#5C7CDB', // blue
    '#BB5CDB', // violet
    '#DB5C7C'  // rose
  ];

  /**
   * The fixed 19-dot candidate palette: one center dot plus a 6-dot inner
   * ring plus a 12-dot outer ring (the 1+6+12 hex-packing of every point
   * within axial hex-distance 2 of the center), 19 = 3*2*(2+1)+1. `(q, r)`
   * are axial hex coordinates; `ColorSeedPicker` converts them to pixels via
   * the standard flat-top formula `x = 1.5*q, y = sqrt(3)*(q/2 + r)`.
   *
   * Colors share one saturation/lightness (63.8%/61%) and derive hue from
   * each dot's physical angle around the center, so walking either ring in
   * angular order sweeps hue smoothly through the full circle: the outer
   * ring's hue equals its angle (0°, 30°, 60°, ... 330°) and the inner
   * ring's hue is that same angle plus a 15° half-step (45°, 105°, ...
   * 345°), so no inner dot repeats an outer dot's color. The center dot
   * sits off both rings and outside `DEFAULT_SEEDS`; `DEFAULT_SEEDS` is
   * exactly the 6 inner-ring dots, so the grid still reads as a color
   * wheel wrapped onto a hexagon.
   */
  static readonly CANDIDATE_GRID: readonly HexGridSlotType[] = [
    { 'hex': '#7FE7D8', 'q': 0, 'r': 0 },
    { 'hex': '#E0B04A', 'q': 1, 'r': 0 },
    { 'hex': '#7CDB5C', 'q': 0, 'r': 1 },
    { 'hex': '#5CDBBB', 'q': -1, 'r': 1 },
    { 'hex': '#5C7CDB', 'q': -1, 'r': 0 },
    { 'hex': '#BB5CDB', 'q': 0, 'r': -1 },
    { 'hex': '#DB5C7C', 'q': 1, 'r': -1 },
    { 'hex': '#DB5C5C', 'q': 2, 'r': -1 },
    { 'hex': '#DB9C5C', 'q': 2, 'r': 0 },
    { 'hex': '#DBDB5C', 'q': 1, 'r': 1 },
    { 'hex': '#9CDB5C', 'q': 0, 'r': 2 },
    { 'hex': '#5CDB5C', 'q': -1, 'r': 2 },
    { 'hex': '#5CDB9C', 'q': -2, 'r': 2 },
    { 'hex': '#5CDBDB', 'q': -2, 'r': 1 },
    { 'hex': '#4FA8E0', 'q': -2, 'r': 0 },
    { 'hex': '#5C5CDB', 'q': -1, 'r': -1 },
    { 'hex': '#9B6FE0', 'q': 0, 'r': -2 },
    { 'hex': '#DB5CDB', 'q': 1, 'r': -2 },
    { 'hex': '#D45BA0', 'q': 2, 'r': -2 }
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
