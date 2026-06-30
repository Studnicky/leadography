import type { ColorRecordInterface } from '../types/index.ts';

import { colorRecordFactory } from './ColorRecordFactory.ts';

export class HexToRgb {
  readonly 'name' = 'hexToRgb';

  apply(hex: string): ColorRecordInterface {
    const result = colorRecordFactory.fromHex(hex);
    return result;
  }
}

/** Singleton instance registered as the `hexToRgb` math primitive. */
export const hexToRgb = new HexToRgb();
