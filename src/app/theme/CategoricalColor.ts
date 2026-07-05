/**
 * CategoricalColor — deterministic identity -> seed-cycling color assignment.
 *
 * Root cause this replaces: every iridis chart-family role (`chart-2..7`,
 * and any tier `-base/-muted/-faint`) is a hue-ROTATION off the single
 * `chart-1` seed winner (see `ExpandFamily`'s `derivedFrom` chains) — so no
 * matter how many of the user's up-to-12 seeds are active, only ONE ever
 * feeds a given role family. This utility instead hashes a stable identity
 * string (an ontology class IRI, an edge predicate IRI, a platform id, ...)
 * directly onto the live ACTIVE SEED SET, so a 12-seed palette actually
 * surfaces up to 12 distinct colors for up to 12 distinct concepts, not one
 * hue-rotated family.
 *
 * `BuildPaletteArtifact` stamps the active, resolved seeds onto the palette's
 * `rgba` map under synthetic `seed-0`..`seed-N` keys (in the user's original
 * selection order) — piggybacking on the SAME `Record<string, RGBA>` shape
 * every `resolve(classIri, palette)`-style call already receives, so no
 * caller's signature has to change to plumb the seed set through.
 *
 * The same identity always resolves to the same color (a pure function of
 * the string + the active seed set), independent of call order — so the
 * same concept (e.g. the ontology class IRI for "Click") reads as the same
 * color everywhere it's colored, whether that's a graph node fill, an edge
 * line, or a future chart series. When more distinct identities exist in a
 * domain than there are active seeds, a second, independent slice of the
 * same hash selects a lightness variant of the seed a colliding identity
 * landed on (full-strength on the first pass, a lighter/darker shade on a
 * collision) so two colliding concepts still read as distinguishable rather
 * than colliding outright.
 *
 * @module
 */

import type { ColorRecordInterfaceType } from './iridis/core/src/types/index.ts';

import { ColorSeed } from './ColorSeed.js';
import { colorRecordFactory } from './iridis/core/src/math/ColorRecordFactory.ts';
import { darken } from './iridis/core/src/math/Darken.ts';
import { lighten } from './iridis/core/src/math/Lighten.ts';

type RgbaType = [number, number, number, number];

/** Live theme palette's role-name -> RGBA map (`PaletteArtifactType['rgba']`). */
type ResolvedPaletteType = Record<string, RgbaType>;

/** Prefix `BuildPaletteArtifact` stamps active-seed entries under: `seed-0`, `seed-1`, ... in original selection order. */
const SEED_KEY_PREFIX = 'seed-';

/**
 * Lightness deltas cycled through on a seed collision, applied in OKLCH via
 * the same `lighten`/`darken` math primitives iridis itself uses. Index 0
 * (no shift) is the first-pass color for whichever identity's hash lands on
 * a seed first; later collisions step through alternating light/dark shades
 * of increasing magnitude.
 */
const VARIANT_LIGHTNESS_DELTAS: readonly number[] = [0, 0.14, -0.14, 0.26, -0.26];

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** RGBA byte-tuple conversions, kept as one cohesive `noun.verb()` group rather than freestanding helpers. */
class Rgba {
  static of(record: ColorRecordInterfaceType): RgbaType {
    return [
      Math.round(record.rgb.r * 255),
      Math.round(record.rgb.g * 255),
      Math.round(record.rgb.b * 255),
      Math.round(record.alpha * 255)
    ];
  }

  /** Lightness-shifts `rgba` by `deltaL` in OKLCH (positive lightens, negative darkens), via the same `lighten`/`darken` primitives iridis itself uses. `deltaL === 0` is a no-op. */
  static shade(rgba: RgbaType, deltaL: number): RgbaType {
    if (deltaL === 0) { return rgba; }
    const [r, g, b, a] = rgba;
    const record = colorRecordFactory.fromRgb(r / 255, g / 255, b / 255, { 'alpha': a / 255 });
    const adjusted = deltaL > 0 ? lighten.apply(record, deltaL) : darken.apply(record, -deltaL);
    return Rgba.of(adjusted);
  }
}

/** Bootstrap fallback before any live palette has resolved: the app's own default seed set. */
const FALLBACK_SEEDS: readonly RgbaType[] = ColorSeed.DEFAULT_SEEDS.map((hex) => { const result = Rgba.of(colorRecordFactory.fromHex(hex));
  return result; });

export class CategoricalColor {
  /** Prefix `BuildPaletteArtifact` stamps active-seed entries under in a resolved palette's `rgba` map. */
  static readonly SEED_KEY_PREFIX = SEED_KEY_PREFIX;

  /**
   * Stamps `colors` (the ordered, resolved seed `ColorRecord`s iridis intake
   * produced from the user's selection) onto `rgba` under `seed-0`..`seed-N`
   * keys, so the active seed set travels through the SAME palette map every
   * `resolve(identity, palette)` call already receives.
   */
  static stampSeeds(rgba: Record<string, RgbaType>, colors: readonly ColorRecordInterfaceType[]): void {
    for (let i = 0; i < colors.length; i++) {
      rgba[`${SEED_KEY_PREFIX}${i}`] = Rgba.of(colors[i]!);
    }
  }

  /** The live palette's active seed set (original selection order), or the app's default seeds when no palette has resolved yet. */
  static activeSeeds(palette: ResolvedPaletteType | null): readonly RgbaType[] {
    if (palette === null) { return FALLBACK_SEEDS; }
    const seeds: RgbaType[] = [];
    for (let i = 0; i < ColorSeed.MAX_SEEDS; i++) {
      const rgba = palette[`${SEED_KEY_PREFIX}${i}`];
      if (rgba === undefined) { break; }
      seeds.push(rgba);
    }
    return seeds.length > 0 ? seeds : FALLBACK_SEEDS;
  }

  /**
   * Deterministically resolves `identity` (an ontology class IRI, an edge
   * predicate IRI, a platform id, ...) to one of the active seeds. The same
   * identity always resolves to the same color for a given active seed set,
   * regardless of call order.
   */
  static resolve(identity: string, palette: ResolvedPaletteType | null): RgbaType {
    const seeds = CategoricalColor.activeSeeds(palette);
    const hash = fnv1a(identity);
    const seedIndex = hash % seeds.length;
    const variantIndex = Math.floor(hash / seeds.length) % VARIANT_LIGHTNESS_DELTAS.length;
    return Rgba.shade(seeds[seedIndex]!, VARIANT_LIGHTNESS_DELTAS[variantIndex]!);
  }
}
