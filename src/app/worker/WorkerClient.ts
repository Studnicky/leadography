/**
 * WorkerClient — typed client for the real orchestration Web Worker.
 *
 * Spawns `src/orchestration/worker.ts` via Vite's worker URL pattern and
 * wraps postMessage / onmessage against the Protocol types (RT-3).
 * Replaces the scaffold worker shim with a real typed Worker connection.
 *
 * @module
 */

import type { Protocol } from './protocol.js';

type MessageHandlerType = (msg: Protocol.WorkerToUiMsgType) => void;

export class WorkerClient {
  private readonly _handlers: Set<MessageHandlerType> = new Set();
  private readonly _worker: Worker;

  constructor() {
    // Vite resolves this URL at build time and emits the worker as a separate chunk.
    this._worker = new Worker(
      new URL('../../orchestration/worker.ts', import.meta.url),
      { 'type': 'module' }
    );
    this._worker.onmessage = (event: MessageEvent<Protocol.WorkerToUiMsgType>) => {
      const msg = event.data;
      for (const handler of this._handlers) {
        handler(msg);
      }
    };
  }

  subscribe(handler: MessageHandlerType): () => void {
    this._handlers.add(handler);
    return () => {
      this._handlers.delete(handler);
    };
  }

  send(msg: Protocol.UiToWorkerMsgType): void {
    this._worker.postMessage(msg);
  }

  terminate(): void {
    this._worker.terminate();
  }
}
