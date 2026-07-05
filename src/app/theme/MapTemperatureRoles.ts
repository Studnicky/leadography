/**
 * MapTemperatureRoles — resolves `map-land` and `map-ocean` to two
 * distinguishable colors, using only hues present in the user's actively
 * selected seed palette.
 *
 * Root cause this replaces: both roles are declared in
 * `leadographyRoleSchema` as `derivedFrom: 'background'` plus a fixed
 * relative `hueOffset` — the same generic `ExpandFamily`/`ResolveRoles`
 * machinery every role family uses. `background` itself resolves to
 * whichever active seed lands nearest the neutral corner of the palette, so
 * `map-land`/`map-ocean`'s absolute hue is an accident of the user's seed
 * selection, not a guaranteed property. This module runs as a post-process
 * stamp over the final `rgba` map: when the active seeds split across warm
 * and cool, land takes the warm-classified seed closest to a warm anchor and
 * ocean takes the cool-classified seed closest to a cool anchor (the anchors
 * are tiebreakers among real seed hues, never a color source themselves).
 * When the active seeds are all one temperature, land and ocean instead take
 * the two active seed hues with the greatest circular distance from each
 * other — no warm/cool label is forced onto colors that don't have that
 * split. When only one seed is active, both roles take that seed's hue and
 * differentiate by lightness/chroma alone (land biased toward the lighter,
 * more saturated end of its declared range; ocean toward the darker, less
 * saturated end). In every branch the resolved hue traces back to an active
 * seed. `ResolveRoles`/`ExpandFamily`'s generic engine is untouched; this
 * only overrides its output for these two roles.
 *
 * @module
 */

import type { ColorRecordInterfaceType, FramingType } from './iridis/core/src/types/index.ts';

import { HueTemperature } from './HueTemperature.js';
import { clamp } from './iridis/core/src/math/Clamp.ts';
import { clamp01 } from './iridis/core/src/math/Clamp01.ts';
import { colorRecordFactory } from './iridis/core/src/math/ColorRecordFactory.ts';
import { roleLightnessRange } from './iridis/core/src/math/RoleLightnessRange.ts';
import { leadographyRoleSchema } from './leadographyRoleSchema.js';

type RgbaType = [number, number, number, number];

/** Warm tiebreaker anchor (amber/orange), degrees — never a hue source, only used to pick among active warm seeds. */
const LAND_ANCHOR_HUE_DEG = 40;

/** Cool tiebreaker anchor (blue), degrees — never a hue source, only used to pick among active cool seeds. */
const OCEAN_ANCHOR_HUE_DEG = 220;

/** Position within a schema-declared [lo, hi] range: `'center'` (unchanged behavior) or biased toward one end for single-seed tonal differentiation. */
type RangeBias = 'center' | 'high' | 'low';

/** A resolved hue for one role plus how to position its lightness/chroma within the schema range. */
type RolePick = {
  'bias': RangeBias;
  'hue': number;
};

/** Circular hue distance in degrees, in [0, 180]. */
function hueDistance(a: number, b: number): number {
  const result = Math.abs(((a - b + 540) % 360) - 180);
  return result;
}

/** Midpoint of a [lo, hi] range. */
function rangeCenter(range: readonly [number, number]): number {
  return (range[0] + range[1]) / 2;
}

/** Resolves a [lo, hi] range to a single value at `bias`'s position. */
function rangeValue(range: readonly [number, number], bias: RangeBias): number {
  if (bias === 'high') { return range[1]; }
  if (bias === 'low') { return range[0]; }
  return rangeCenter(range);
}

/**
 * Closest hue to `anchorDeg` among `hues`. `hues` is guaranteed non-empty by
 * every caller (each only invokes this after confirming at least one active
 * seed classifies into the required temperature) — the `anchorDeg` return is
 * unreachable dead code kept only to satisfy strict-mode array typing.
 */
function pickClosestToAnchor(hues: readonly number[], anchorDeg: number): number {
  let bestHue: number | undefined;
  let bestDistance = Infinity;
  for (const h of hues) {
    const distance = hueDistance(h, anchorDeg);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestHue = h;
    }
  }
  return bestHue ?? anchorDeg;
}

/**
 * The two active-seed hues with the greatest circular distance from each
 * other. `hues` is guaranteed to have at least two entries by its only
 * caller — the single-entry fallback below is unreachable dead code kept
 * only to satisfy strict-mode array typing.
 */
function pickMostDistantPair(hues: readonly number[]): [number, number] {
  let best: [number, number] | undefined;
  let bestDistance = -1;
  for (const [i, a] of hues.entries()) {
    for (const [j, b] of hues.entries()) {
      if (j <= i) { continue; }
      const distance = hueDistance(a, b);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = [a, b];
      }
    }
  }
  const fallbackHue = hues[0] ?? LAND_ANCHOR_HUE_DEG;
  return best ?? [fallbackHue, fallbackHue];
}

/**
 * Picks `map-land`/`map-ocean` hues from only the active seed palette.
 *
 * - Active seeds split across warm and cool: land takes the warm-classified
 *   seed closest to `LAND_ANCHOR_HUE_DEG`, ocean takes the cool-classified
 *   seed closest to `OCEAN_ANCHOR_HUE_DEG` — both anchors are tiebreakers
 *   among real seed hues, never a color source.
 * - Active seeds are all one temperature, two or more seeds active: land and
 *   ocean take the two active hues with the greatest circular distance from
 *   each other, whichever of the pair sits closer to `LAND_ANCHOR_HUE_DEG`
 *   going to land.
 * - Exactly one active seed: both roles take that seed's hue; differentiation
 *   comes from lightness/chroma bias alone (see {@link RolePick}).
 * - No active seeds: unreachable in practice (the theme picker always keeps
 *   at least one seed active); the anchors stand in only so this function
 *   stays total.
 */
function pickLandOceanHues(colors: readonly ColorRecordInterfaceType[]): { 'land': RolePick; 'ocean': RolePick } {
  if (colors.length === 0) {
    return { 'land': { 'bias': 'center', 'hue': LAND_ANCHOR_HUE_DEG }, 'ocean': { 'bias': 'center', 'hue': OCEAN_ANCHOR_HUE_DEG } };
  }

  const hues = colors.map((c) => { const result = c.oklch.h;
    return result; });
  const warmHues = hues.filter((h) => { return HueTemperature.of(h) === 'warm'; });
  const coolHues = hues.filter((h) => { return HueTemperature.of(h) === 'cool'; });

  if (warmHues.length > 0 && coolHues.length > 0) {
    return {
      'land':  { 'bias': 'center', 'hue': pickClosestToAnchor(warmHues, LAND_ANCHOR_HUE_DEG) },
      'ocean': { 'bias': 'center', 'hue': pickClosestToAnchor(coolHues, OCEAN_ANCHOR_HUE_DEG) }
    };
  }

  const firstHue = hues[0];
  if (hues.length === 1 && firstHue !== undefined) {
    return { 'land': { 'bias': 'high', 'hue': firstHue }, 'ocean': { 'bias': 'low', 'hue': firstHue } };
  }

  const [hueA, hueB] = pickMostDistantPair(hues);
  const aIsLand = hueDistance(hueA, LAND_ANCHOR_HUE_DEG) <= hueDistance(hueB, LAND_ANCHOR_HUE_DEG);
  return {
    'land':  { 'bias': 'center', 'hue': aIsLand ? hueA : hueB },
    'ocean': { 'bias': 'center', 'hue': aIsLand ? hueB : hueA }
  };
}

/** RGBA byte-tuple conversion, matching `CategoricalColor.ts`'s module-private `Rgba` helper. */
class Rgba {
  static of(record: ColorRecordInterfaceType): RgbaType {
    return [
      Math.round(record.rgb.r * 255),
      Math.round(record.rgb.g * 255),
      Math.round(record.rgb.b * 255),
      Math.round(record.alpha * 255)
    ];
  }
}

/**
 * Guarantees `map-land`/`map-ocean` resolve to two distinguishable colors
 * drawn only from the active seed palette.
 *
 * `stamp` mutates `rgba` in place AND returns the full resolved
 * {@link ColorRecordInterfaceType} for each stamped role, keyed by role
 * name — its `.hex` decodes to the same value written into `rgba`. Callers
 * that also hold a separately-emitted CSS-variable stylesheet string
 * (resolved before this stamp runs) use the returned records — both `.hex`
 * and `.displayP3` — to bring that string's `map-land`/`map-ocean`
 * declarations (the plain sRGB one AND the `color(display-p3 ...)`
 * wide-gamut override) back into agreement with the stamped `rgba`, so
 * every consumer of these two roles — JS reading `rgba`, and CSS reading
 * the custom property on any gamut of display — resolves to the same
 * color.
 */
export class MapTemperatureRoles {
  static stamp(
    rgba: Record<string, RgbaType>,
    colors: readonly ColorRecordInterfaceType[],
    framing: FramingType | undefined
  ): ReadonlyMap<string, ColorRecordInterfaceType> {
    const recordByRole = new Map<string, ColorRecordInterfaceType>();
    const picks = pickLandOceanHues(colors);
    MapTemperatureRoles._stampOne(rgba, framing, 'map-land', picks.land, recordByRole);
    MapTemperatureRoles._stampOne(rgba, framing, 'map-ocean', picks.ocean, recordByRole);
    return recordByRole;
  }

  private static _stampOne(
    rgba: Record<string, RgbaType>,
    framing: FramingType | undefined,
    roleName: string,
    pick: RolePick,
    recordByRole: Map<string, ColorRecordInterfaceType>
  ): void {
    if (rgba[roleName] === undefined) { return; }

    const role = leadographyRoleSchema.roles.find((r) => {return r.name === roleName;});
    if (role === undefined) { return; }

    const lightnessRange = roleLightnessRange.apply(role.lightnessRange, framing);
    if (lightnessRange === undefined) { return; }
    const chromaRange = role.chromaRange;
    if (chromaRange === undefined) { return; }

    const l = clamp01.apply(rangeValue(lightnessRange, pick.bias));
    const c = clamp.apply(0, 0.5, rangeValue(chromaRange, pick.bias));

    const record = colorRecordFactory.fromOklch(l, c, pick.hue, { 'alpha': 1 });
    rgba[roleName] = Rgba.of(record);
    recordByRole.set(roleName, record);
  }
}
