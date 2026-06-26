/**
 * Rng — deterministic seeded PRNG using the mulberry32 algorithm.
 * Identical seed produces identical sequence. No side effects on global state.
 * Object shape is defined at creation for V8 hidden-class stability.
 *
 * @module
 */

export namespace Rng {

  /**
   * The public API surface returned by Rng.create. All properties are defined
   * at construction time so V8 assigns a single hidden class.
   */
  export type ApiType = {
    bool(input: { readonly 'probability': number }): boolean;
    float(input: { readonly 'max': number; readonly 'min': number }): number;
    int(input: { readonly 'max': number; readonly 'min': number }): number;
    next(): number;
    pick<T>(input: { readonly 'items': readonly T[] }): T;
    shuffle<T>(input: { readonly 'items': readonly T[] }): T[];
  };

  /**
   * Creates a new RNG instance seeded with the given value.
   * The mulberry32 algorithm produces a high-quality 32-bit PRNG output
   * suitable for deterministic mock-data generation.
   */
  export const create = (input: { readonly 'seed': number }): ApiType => {
    // mutable state — lives entirely inside this closure
    let s = input.seed | 0;

    const next = (): number => {
      s = (s + 0x6D2B79F5) | 0;
      const z1 = Math.imul(s ^ (s >>> 15), 1 | s);
      const z2 = (z1 + Math.imul(z1 ^ (z1 >>> 7), 61 | z1)) | 0;
      return ((z2 ^ (z2 >>> 14)) >>> 0) / 4294967296;
    };

    return {
      'bool': (input: { readonly 'probability': number }): boolean => {
        return next() < input.probability;
      },
      'float': (input: { readonly 'max': number; readonly 'min': number }): number => {
        return input.min + next() * (input.max - input.min);
      },
      'int': (input: { readonly 'max': number; readonly 'min': number }): number => {
        const result = Math.floor(input.min + next() * (input.max - input.min + 1));
        return result;
      },
      'next': next,
      'pick': <T>(input: { readonly 'items': readonly T[] }): T => {
        if (input.items.length === 0) {
          throw new Error('Rng.pick: items array must not be empty');
        }
        const idx = Math.floor(next() * input.items.length);
        const item = input.items[idx];
        if (item === undefined) {
          throw new Error('Rng.pick: index out of bounds');
        }
        return item;
      },
      'shuffle': <T>(input: { readonly 'items': readonly T[] }): T[] => {
        const arr = [...input.items];
        const len = arr.length;
        for (let i = len - 1; i > 0; i -= 1) {
          const j = Math.floor(next() * (i + 1));
          const a = arr[i];
          const b = arr[j];
          if (a !== undefined && b !== undefined) {
            arr[i] = b;
            arr[j] = a;
          }
        }
        return arr;
      }
    };
  };

}
