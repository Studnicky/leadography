/**
 * AggregateDeltaCacheType — worker.ts's memoized `aggregate:delta` payload,
 * keyed by the pocket metrics version it was derived from.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

export type AggregateDeltaCacheType = {
  'metricsVersion': number;
  'pockets': Protocol.GeoSegmentMetricsType[];
};
