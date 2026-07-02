import type { OklchInterfaceType } from '../types/Color.ts';

/** Result of {@link import('./GamutMapSrgb.ts').gamutMapSrgb}'s gamut-mapping binary search. */
export type GamutMapResultInterfaceType = OklchInterfaceType & {
  /** `true` when the input OKLCH was already inside sRGB (no chroma reduction applied). */
  'inGamut': boolean;
};
