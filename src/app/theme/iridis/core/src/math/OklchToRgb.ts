import type { ColorRecordInterface } from '../types/index.ts';

import { colorRecordFactory } from './ColorRecordFactory.ts';

export class OklchToRgb {
  readonly 'name' = 'oklchToRgb';

  apply(l: number, c: number, h: number, alpha = 1): ColorRecordInterface {
    const result = colorRecordFactory.fromOklch(l, c, h, alpha);
    return result;
  }
}

/** Singleton instance registered as the `oklchToRgb` math primitive. */
export const oklchToRgb = new OklchToRgb();
