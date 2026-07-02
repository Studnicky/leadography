/**
 * postRejectRows — posts a batch of rejects as one or more `reject:row`
 * messages instead of one message per row (F-PERF-1). An unbatched per-row
 * postMessage produced O(R) structured-clone round-trips (and O(R) full
 * reducer re-renders) on a high-reject-rate upload.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { RejectCapture } from '../dags/state/RejectCapture.js';

/** Rows per `reject:row` message — mirrors the reducer's REJECTS_CAP retention window. */
const REJECT_FLUSH_SIZE = 500;

export function postRejectRows(
  ctx: { 'postMessage'(msg: unknown): void },
  rejects: readonly RejectCapture.Type[],
  uploadIdFor: (reject: RejectCapture.Type) => string
): void {
  for (let i = 0; i < rejects.length; i += REJECT_FLUSH_SIZE) {
    const chunk = rejects.slice(i, i + REJECT_FLUSH_SIZE);
    ctx.postMessage({
      'rows': chunk.map((reject) => {
        return {
          'raw': reject.rawRow ?? {},
          'reason': reject.reason,
          'rowIndex': reject.rowIndex ?? 0,
          'uploadId': uploadIdFor(reject)
        };
      }),
      'type': 'reject:row'
    } satisfies Protocol.RejectRowMsgType);
  }
}
