/**
 * createEmptySampleRuntimeState — the empty/initial `SampleRuntimeStateType`,
 * used by worker.ts on boot and on `clear`/eviction resets.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { SampleRuntimeStateType } from './SampleRuntimeStateType.js';

export function createEmptySampleRuntimeState(): SampleRuntimeStateType {
  return {
    'recordIriIndex': new Map<string, { 'lat': number; 'lng': number; 'pocketId': string }>(),
    'recordPocketIriIndex': new Map<string, Set<string>>(),
    'recordPocketRecordsIndex': new Map<string, GeoSegmentMetrics.SampleRecordsType>(),
    'records': [],
    'version': 0
  };
}
