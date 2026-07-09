/**
 * ColorRecordToRgba — converts a resolved iridis `ColorRecord` to the
 * `[r, g, b, a]` byte-tuple shape every palette `rgba` map stores its
 * entries under.
 *
 * @module
 */

import type { ColorRecordInterfaceType } from './iridis/core/src/types/index.ts';

export type RgbaType = [number, number, number, number];

export class ColorRecordToRgba {
  static of(record: ColorRecordInterfaceType): RgbaType {
    return [
      Math.round(record.rgb.r * 255),
      Math.round(record.rgb.g * 255),
      Math.round(record.rgb.b * 255),
      Math.round(record.alpha * 255)
    ];
  }
}
