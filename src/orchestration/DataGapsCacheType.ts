/**
 * DataGapsCacheType — worker.ts's memoized `data:gap` payload, keyed by the
 * pocket metrics version and minimum-baseline-sample threshold it was
 * derived from.
 *
 * @module
 */

import type { DataGap } from '../schemas/analysis/DataGap.js';

export type DataGapsCacheType = {
  'gaps': DataGap.Type[];
  'globalWarnings': string[];
  'lowSamplePocketIds': string[];
  'metricsVersion': number;
  'minBaselineSamples': number;
};
