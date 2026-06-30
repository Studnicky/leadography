import type { ColorRecordInterface } from '../types/index.ts';

import { colorRecordFactory } from './ColorRecordFactory.ts';

export class RgbToOklch {
  readonly 'name' = 'rgbToOklch';

  apply(r: number, g: number, b: number, alpha = 1): ColorRecordInterface {
    const result = colorRecordFactory.fromRgb(r, g, b, alpha);
    return result;
  }
}

/** Singleton instance registered as the `rgbToOklch` math primitive. */
export const rgbToOklch = new RgbToOklch();
