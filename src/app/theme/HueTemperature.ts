/**
 * HueTemperature — classifies any OKLCH hue (degrees, any real number) into
 * `'warm'` or `'cool'`, the binary the map's land/ocean hue-temperature
 * guarantee (see `MapTemperatureRoles.ts`) is built on.
 *
 * @module
 */

type HueTemperatureType = 'cool' | 'warm';

/**
 * Lower bound (inclusive) of the warm arc, in degrees, before the `+30`
 * normalization shift below. Reds through yellows.
 */
const WARM_START_DEG = -30;

/**
 * Width, in degrees, of the warm arc starting at `WARM_START_DEG`. The
 * remaining `360 - WARM_ARC_WIDTH_DEG` degrees are cool — together the two
 * arcs cover the full circle with no gap and no overlap. Must extend past
 * true OKLCH yellow (h ≈ 109°, not the ≈60° a HSL-hue intuition would
 * suggest) while stopping short of yellow-green/green (h ≈ 130-145°); 145
 * puts the warm/cool boundary at h = 115°, inside that gap.
 */
const WARM_ARC_WIDTH_DEG = 145;

/** Classifies OKLCH hues into warm/cool for the map temperature guarantee. */
export class HueTemperature {
  static of(hueDeg: number): HueTemperatureType {
    const normalized = ((hueDeg - WARM_START_DEG) % 360 + 360) % 360;
    return normalized < WARM_ARC_WIDTH_DEG ? 'warm' : 'cool';
  }
}
