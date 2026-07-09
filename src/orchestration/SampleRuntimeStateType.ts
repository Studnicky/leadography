/**
 * SampleRuntimeStateType — worker.ts's capped FIFO sample ring of decoded
 * canonical records, plus the record/pocket indexes derived from it.
 * Retained for the deferred reify/embed stages and map/viewport queries.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

export type SampleRuntimeStateType = {
  'recordIriIndex': Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>;
  'recordPocketIriIndex': Map<string, Set<string>>;
  'recordPocketRecordsIndex': Map<string, GeoSegmentMetrics.SampleRecordsType>;
  'records': GeoSegmentMetrics.SampleRecordsType;
  'version': number;
};
