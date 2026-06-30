/**
 * Options — resolves user-facing GeneratorOptions to a fully-specified
 * ResolvedOptions by applying defaults and validating the count field.
 *
 * @module
 */

import type { GeneratorOptions } from '../types/GeneratorOptions.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

import { CountryCentroid } from '../../geo/CountryCentroid.js';

export namespace Options {

  const DEFAULT_CHAOS = 0.25;
  const DEFAULT_GZIP = false;
  const DEFAULT_SEED = 1337;

  /**
   * Applies defaults and validates. Throws if count is negative.
   * chaos is clamped to [0, 1] by convention but not enforced here —
   * generators treat values > 1 as "maximum chaos".
   *
   * blankFillRate: if provided, must be finite; clamped to [0, 0.9]. Default null.
   * targetCountry: if provided, must resolve via CountryCentroid.lookup; throws RangeError
   *   when the code is absent from the centroid table. Default null.
   */
  export const resolve = (input: { readonly 'options': GeneratorOptions.Type }): ResolvedOptions.Type => {
    const { options } = input;
    if (options.count < 0) {
      throw new RangeError(`Options.resolve: count must be >= 0, got ${String(options.count)}`);
    }

    let blankFillRate: number | null = null;
    if (options.blankFillRate !== undefined) {
      if (!Number.isFinite(options.blankFillRate)) {
        throw new RangeError(`Options.resolve: blankFillRate must be finite, got ${String(options.blankFillRate)}`);
      }
      blankFillRate = Math.min(0.9, Math.max(0, options.blankFillRate));
    }

    let targetCountry: string | null = null;
    if (options.targetCountry !== undefined) {
      const centroid = CountryCentroid.lookup({ 'country': options.targetCountry });
      if (centroid === null) {
        throw new RangeError(`Options.resolve: targetCountry '${options.targetCountry}' not found in CountryCentroid table`);
      }
      targetCountry = options.targetCountry;
    }

    return {
      'blankFillRate': blankFillRate,
      'chaos': options.chaos ?? DEFAULT_CHAOS,
      'count': options.count,
      'gzip': options.gzip ?? DEFAULT_GZIP,
      'seed': options.seed ?? DEFAULT_SEED,
      'targetCountry': targetCountry
    };
  };

}
