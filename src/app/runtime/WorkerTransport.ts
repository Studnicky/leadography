/**
 * WorkerTransport — minimal DIP seam between WorkerClient and WorkerQueryClient.
 *
 * Depends only on the protocol types — no browser API surface, no Worker
 * constructor. An in-process driver for tests can satisfy this interface without
 * spawning a real Web Worker.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export interface WorkerTransportInterface {
  onMessage(handler: (msg: Protocol.WorkerToUiMsgType) => void): () => void;
  send(msg: Protocol.UiToWorkerMsgType): void;
}
