/**
 * ResolvedOptions — generator options with all defaults applied and all fields
 * required. Produced by Options.resolve from a GeneratorOptions value.
 *
 * @module
 */

export namespace ResolvedOptions {

  export type Type = {
    'anchorJitterDeg': number;
    'approvalRateTierA': number;
    'approvalRateTierB': number;
    'blankFillRate': number | null;
    'chaos': number;
    'count': number;
    'emptyRateMax': number;
    'emptyRateMin': number;
    'geoClusterProb': number;
    'geoTierBias': number;
    'gzip': boolean;
    'payoutMax': number;
    'payoutMin': number;
    'revenueMax': number;
    'revenueMin': number;
    'seed': number;
    'targetCountry': string | null;
  };

}
