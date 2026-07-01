/**
 * GeneratorOptions — the user-facing configuration for all platform generators.
 * Optional fields have defaults applied by Options.resolve before generation.
 *
 * New knobs (anchorJitterDeg, approvalRateTierA/B, emptyRateMin/Max, geoClusterProb,
 * geoTierBias, payoutMin/Max, revenueMin/Max) mirror GenConfigEntity fields and
 * flow through from the FSM via Options.resolve.
 *
 * @module
 */

export namespace GeneratorOptions {

  export type Type = {
    'anchorJitterDeg'?: number;
    'approvalRateTierA'?: number;
    'approvalRateTierB'?: number;
    'blankFillRate'?: number;
    'chaos'?: number;
    'count': number;
    'emptyRateMax'?: number;
    'emptyRateMin'?: number;
    'geoClusterProb'?: number;
    'geoTierBias'?: number;
    'gzip'?: boolean;
    'payoutMax'?: number;
    'payoutMin'?: number;
    'revenueMax'?: number;
    'revenueMin'?: number;
    'seed'?: number;
    'targetCountry'?: string;
  };

}
