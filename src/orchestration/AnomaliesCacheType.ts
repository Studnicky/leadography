/**
 * AnomaliesCacheType — worker.ts's memoized anomaly-detection result, keyed
 * by the pocket metrics version it was derived from.
 *
 * @module
 */

import type { AnomalyDetector } from '../alerts/AnomalyDetector.js';

export type AnomaliesCacheType = {
  'anomalies': ReturnType<typeof AnomalyDetector.detect>;
  'metricsVersion': number;
};
