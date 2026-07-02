/**
 * ViewportRecordsCap — windowing helper for the record-level LOD tier
 * (F-map-lod-1).
 *
 * Pure and side-effect-free (no graph, no worker state) so the cap-honesty
 * contract — `returned` ≤ `total`, and `total` is always the FULL uncapped
 * match count, never silently dropped — can be unit-tested directly without
 * spinning up a full ingest pipeline. `ViewportRecordsHandler` in worker.ts
 * is the sole caller.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

/** Cap on returned points for a single `records:viewport` response. */
const CAP = 5_000;

export namespace ViewportRecordsCap {

  export type WindowedResultType = {
    'points': Protocol.RecordPointType[];
    'returned': number;
    'total': number;
  };

  /**
   * Windows `points` to at most `CAP` entries. `total` always reflects the
   * full, uncapped match count so a caller whose `returned < total` can
   * render an honest "showing N of M — zoom in further" state instead of a
   * silent truncation.
   */
  export function apply(points: readonly Protocol.RecordPointType[]): WindowedResultType {
    const total = points.length;
    const capped = total > CAP ? points.slice(0, CAP) : [...points];
    return { 'points': capped, 'returned': capped.length, 'total': total };
  }

}
