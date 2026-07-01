/**
 * Options — resolves user-facing GeneratorOptions to a fully-specified
 * ResolvedOptions by applying defaults and validating the count field.
 *
 * Defaults for new knobs come from GenConfigEntity.DEFAULTS — a single
 * authoritative source, no module-level constants here.
 *
 * @module
 */

import type { GeneratorOptions } from '../types/GeneratorOptions.js';
import type { ResolvedOptions } from '../types/ResolvedOptions.js';

import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';

export namespace Options {

  const D = GenConfigEntity.DEFAULTS;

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
      'anchorJitterDeg': options.anchorJitterDeg ?? D.anchorJitterDeg,
      'approvalRateTierA': options.approvalRateTierA ?? D.approvalRateTierA,
      'approvalRateTierB': options.approvalRateTierB ?? D.approvalRateTierB,
      'blankFillRate': blankFillRate,
      'chaos': options.chaos ?? 0.25,
      'count': options.count,
      'emptyRateMax': options.emptyRateMax ?? D.emptyRateMax,
      'emptyRateMin': options.emptyRateMin ?? D.emptyRateMin,
      'geoClusterProb': options.geoClusterProb ?? D.geoClusterProb,
      'geoTierBias': options.geoTierBias ?? D.geoTierBias,
      'gzip': options.gzip ?? D.gzip,
      'payoutMax': options.payoutMax ?? D.payoutMax,
      'payoutMin': options.payoutMin ?? D.payoutMin,
      'revenueMax': options.revenueMax ?? D.revenueMax,
      'revenueMin': options.revenueMin ?? D.revenueMin,
      'seed': options.seed ?? D.seed,
      'targetCountry': targetCountry
    };
  };

}
