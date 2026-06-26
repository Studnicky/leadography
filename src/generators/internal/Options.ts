/**
 * Options — resolves user-facing GeneratorOptions to a fully-specified
 * ResolvedOptions by applying defaults and validating the count field.
 *
 * @module
 */

import type { GeneratorOptions } from '../types/GeneratorOptions.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

export namespace Options {

  const DEFAULT_CHAOS = 0.25;
  const DEFAULT_GZIP = false;
  const DEFAULT_SEED = 1337;

  /**
   * Applies defaults and validates. Throws if count is negative.
   * chaos is clamped to [0, 1] by convention but not enforced here —
   * generators treat values > 1 as "maximum chaos".
   */
  export const resolve = (input: { readonly 'options': GeneratorOptions.Type }): ResolvedOptions.Type => {
    const { options } = input;
    if (options.count < 0) {
      throw new RangeError(`Options.resolve: count must be >= 0, got ${String(options.count)}`);
    }
    return {
      'chaos': options.chaos ?? DEFAULT_CHAOS,
      'count': options.count,
      'gzip': options.gzip ?? DEFAULT_GZIP,
      'seed': options.seed ?? DEFAULT_SEED
    };
  };

}
