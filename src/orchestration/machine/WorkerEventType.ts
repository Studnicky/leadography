/**
 * WorkerEventType — the FSM's input alphabet. A direct alias of
 * `Protocol.UiToWorkerMsgType` (worker.ts's existing UI→Worker message
 * contract) — not a redeclared union. worker.ts's debounced
 * `scheduleLiveGraphStoreSync`/`scheduleLiveSemanticSync`/
 * `scheduleCurrentWorkerPersistence` sync work is driven by internal
 * task-queue enqueue calls, not external timer events dispatchable through
 * this contract, so no internal-only event variants are added here (Wave 0
 * scaffold — see `WorkerStateType.ts`'s categorization doc).
 *
 * @module
 */

import type { Protocol } from '../../app/worker/protocol.js';

export type WorkerEventType = Protocol.UiToWorkerMsgType;
