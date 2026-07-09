/**
 * createEmptyPocketRuntimeState — the empty/initial `PocketRuntimeStateType`,
 * used by worker.ts on boot and on `clear`.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { PocketRuntimeStateType } from './PocketRuntimeStateType.js';

export function createEmptyPocketRuntimeState(): PocketRuntimeStateType {
  return {
    'metrics': {},
    'metricsVersion': 0,
    'projections': new Map<string, Protocol.GeoSegmentMetricsType>(),
    'versions': new Map<string, number>()
  };
}
