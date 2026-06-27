/**
 * WorkerClient — thin adapter over the orchestration Web Worker.
 *
 * No app logic. Spawns the worker, routes postMessage bidirectionally.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export class WorkerClient {

  private readonly _handlers = new Set<(msg: Protocol.WorkerToUiMsgType) => void>();
  private readonly _worker: Worker;

  constructor() {
    this._worker = new Worker(
      new URL('../../orchestration/worker.ts', import.meta.url),
      { 'type': 'module' }
    );
    this._worker.onmessage = (event: MessageEvent<Protocol.WorkerToUiMsgType>) => {
      for (const h of this._handlers) {
        h(event.data);
      }
    };
  }

  send(msg: Protocol.UiToWorkerMsgType): void {
    this._worker.postMessage(msg);
  }

  onMessage(handler: (msg: Protocol.WorkerToUiMsgType) => void): () => void {
    this._handlers.add(handler);
    return () => {
      this._handlers.delete(handler);
    };
  }

  terminate(): void {
    this._worker.terminate();
  }

}
