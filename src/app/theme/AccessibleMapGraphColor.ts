/**
 * AccessibleMapGraphColor — contrast-checked display colors for map and graph
 * marks that sit directly over the map land/water backgrounds.
 *
 * @module
 */

type RgbaType = [number, number, number, number];

const CONTRAST_AAA = 7;
const MIN_RGB_DISTANCE = 72;
const MAP_OCEAN_FALLBACK: RgbaType = [32, 50, 76, 255];
const MAP_LAND_FALLBACK: RgbaType = [64, 74, 88, 255];

const FIXED_CANDIDATES: readonly RgbaType[] = [
  [255, 255, 255, 255],
  [255, 255, 210, 255],
  [215, 255, 255, 255],
  [210, 255, 210, 255],
  [255, 230, 220, 255],
  [235, 225, 255, 255],
  [255, 230, 180, 255],
  [180, 255, 230, 255],
  [150, 255, 160, 255],
  [120, 255, 255, 255],
  [255, 244, 128, 255],
  [10, 10, 10, 255],
  [40, 0, 90, 255],
  [85, 0, 25, 255],
  [0, 62, 42, 255],
  [0, 35, 92, 255],
  [86, 52, 0, 255]
];

function clampByte(value: number): number {
  const result = Math.max(0, Math.min(255, Math.round(value)));
  return result;
}

function opaque(color: ArrayLike<number>): RgbaType {
  return [clampByte(color[0] ?? 0), clampByte(color[1] ?? 0), clampByte(color[2] ?? 0), 255];
}

function mix(a: RgbaType, b: RgbaType, amount: number): RgbaType {
  return [
    clampByte(a[0] + (b[0] - a[0]) * amount),
    clampByte(a[1] + (b[1] - a[1]) * amount),
    clampByte(a[2] + (b[2] - a[2]) * amount),
    255
  ];
}

function linearChannel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function luminance(color: RgbaType): number {
  return 0.2126 * linearChannel(color[0])
    + 0.7152 * linearChannel(color[1])
    + 0.0722 * linearChannel(color[2]);
}

function rgbDistance(a: RgbaType, b: RgbaType): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function minContrast(color: RgbaType, backgrounds: readonly RgbaType[]): number {
  let min = Infinity;
  for (const background of backgrounds) {
    const ratio = AccessibleMapGraphColor.contrastRatio(color, background);
    if (ratio < min) { min = ratio; }
  }
  return min;
}

function minDistance(color: RgbaType, used: readonly RgbaType[]): number {
  if (used.length === 0) { return Infinity; }
  let min = Infinity;
  for (const other of used) {
    const distance = rgbDistance(color, other);
    if (distance < min) { min = distance; }
  }
  return min;
}

function candidatesFor(base: RgbaType): RgbaType[] {
  const black: RgbaType = [0, 0, 0, 255];
  const white: RgbaType = [255, 255, 255, 255];
  return [
    base,
    mix(base, white, 0.25),
    mix(base, white, 0.45),
    mix(base, white, 0.62),
    mix(base, white, 0.78),
    mix(base, white, 0.9),
    mix(base, black, 0.25),
    mix(base, black, 0.45),
    mix(base, black, 0.62),
    mix(base, black, 0.78),
    mix(base, black, 0.9),
    ...FIXED_CANDIDATES
  ];
}

export class AccessibleMapGraphColor {
  static contrastRatio(foreground: RgbaType, background: RgbaType): number {
    const a = luminance(foreground);
    const b = luminance(background);
    const lighter = Math.max(a, b);
    const darker = Math.min(a, b);
    return (lighter + 0.05) / (darker + 0.05);
  }

  static mapBackgrounds(palette: Record<string, RgbaType> | null): readonly RgbaType[] {
    return [
      opaque(palette?.['map-ocean'] ?? MAP_OCEAN_FALLBACK),
      opaque(palette?.['map-land'] ?? MAP_LAND_FALLBACK)
    ];
  }

  static resolve(baseColor: ArrayLike<number>, backgrounds: readonly RgbaType[], used: readonly RgbaType[] = []): RgbaType {
    const base = opaque(baseColor);
    const candidates = candidatesFor(base);
    let best = candidates[0]!;
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      const contrast = minContrast(candidate, backgrounds);
      const distance = minDistance(candidate, used);
      const passesContrast = contrast >= CONTRAST_AAA;
      const passesDistance = distance >= MIN_RGB_DISTANCE;
      const sourceDistance = rgbDistance(candidate, base);
      const distinctScore = used.length === 0 ? 0 : Math.min(distance, 220) * 20;
      const score = (passesContrast ? 10_000 : contrast * 1_000)
        + (passesDistance ? 1_000 : 0)
        + distinctScore
        - sourceDistance * 0.25;
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  }

  static sequence(baseColors: readonly ArrayLike<number>[], backgrounds: readonly RgbaType[]): RgbaType[] {
    const used: RgbaType[] = [];
    for (const color of baseColors) {
      used.push(AccessibleMapGraphColor.resolve(color, backgrounds, used));
    }
    return used;
  }
}
