/**
 * inProcessWorker — in-process driver for the orchestration worker.
 *
 * Drives the REAL worker.ts handlers in Node without spawning a browser Web Worker.
 * Before importing worker.ts, installs a real message pump on globalThis so the
 * worker's module-level `addEventListener` / `postMessage` calls route correctly.
 *
 * The worker module is cached by Node's ESM loader after the first dynamic import,
 * so its module-level state (activeContainer, activeMetrics, registry, etc.)
 * persists for the lifetime of the test process. Call `sendClear()` between
 * test suites that require isolated state.
 *
 * Upload message shape (from Protocol.UploadMsgType):
 *   { type: 'upload', uploadId: string, file: File }
 *
 * Readiness signal: `embed:complete` — emitted once reify/embed/coref have
 * completed for an upload. Deferred cross-upload reattribution may still post
 * trailing aggregate/data-gap/anomaly updates after this signal.
 *
 * Browser-only dependency report:
 *   ServiceContainer.prepareEmbed() with forBrowser:true imports TransformersEmbedder
 *   which dynamically fetches @huggingface/transformers from the CDN URL
 *   'https://esm.run/@huggingface/transformers'. Node.js ESM does not support https:
 *   scheme imports (Error: Only URLs with a scheme in: file and data are supported).
 *   Fix applied in worker.ts: forBrowser is now derived from 'indexedDB' in globalThis
 *   (false in Node → StubEmbedder; true in browser → TransformersEmbedder).
 *
 * @module
 */

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';
import { Generators } from '../../src/generators/index.js';
import { bytesBlobPart } from './bytesBlobPart.js';

// ── Module-level pump state ───────────────────────────────────────────────────
// Installed exactly once per process — the worker's addEventListener call runs
// at module-load time and captures the dispatcher into workerDispatcher.

type MessageDispatcher = (event: { 'data': unknown }) => void;

let workerDispatcher: MessageDispatcher | null = null;
const uiListeners = new Set<(msg: Protocol.WorkerToUiMsgType) => void>();
let workerImported = false;

function installPump(): void {
  // Capture the worker's message dispatcher when it calls addEventListener.
  Object.defineProperty(globalThis, 'addEventListener', {
    'configurable': true,
    'value': (type: string, handler: MessageDispatcher): void => {
      if (type === 'message') {
        workerDispatcher = handler;
      }
    },
    'writable': true
  });

  // Fan out worker->UI messages to all registered listeners.
  Object.defineProperty(globalThis, 'postMessage', {
    'configurable': true,
    'value': (msg: unknown): void => {
      for (const listener of uiListeners) {
        listener(msg as Protocol.WorkerToUiMsgType);
      }
    },
    'writable': true
  });
}

// ── Worker boot ───────────────────────────────────────────────────────────────

/**
 * Install the pump (if not already installed) and dynamically import worker.ts.
 * Idempotent — safe to call multiple times; the module is only loaded once.
 * Waits a tick after import to let Hydrate.boot's async chain settle.
 */
export async function bootWorker(): Promise<void> {
  if (workerImported) {
    return;
  }
  installPump();
  // The path is relative to this file (tests/support/inProcessWorker.ts).
  await import('../../src/orchestration/worker.ts');
  workerImported = true;
  // Yield to the microtask queue so Hydrate.boot's IndexedDb fall-through
  // (async) completes before callers dispatch the first upload.
  await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
}

// ── Transport factory ─────────────────────────────────────────────────────────

/**
 * Returns a WorkerTransportInterface that routes messages through the in-process pump.
 * Requires bootWorker() to have been called first.
 *
 * send()      — dispatches a MessageEvent into the worker's captured dispatcher.
 * onMessage() — subscribes to messages posted by the worker; returns unsubscribe.
 */
export function createInProcessTransport(): WorkerTransportInterface {
  return {
    send(msg: Protocol.UiToWorkerMsgType): void {
      if (workerDispatcher === null) {
        throw new Error('inProcessWorker: dispatcher not registered — call bootWorker() first');
      }
      workerDispatcher({ 'data': msg });
    },
    onMessage(handler: (msg: Protocol.WorkerToUiMsgType) => void): () => void {
      uiListeners.add(handler);
      return (): void => {
        uiListeners.delete(handler);
      };
    }
  };
}

/**
 * Boot the in-process worker and return a ready WorkerTransportInterface.
 * Combines bootWorker() + createInProcessTransport() for convenience.
 */
export async function buildInProcessTransport(): Promise<WorkerTransportInterface> {
  await bootWorker();
  return createInProcessTransport();
}

// ── Message-wait helper ───────────────────────────────────────────────────────

/**
 * Subscribe to `transport` and resolve with the first WorkerToUiMsgType of
 * `type` for which `match` returns true. Rejects if `timeoutMs` elapses first.
 */
export function waitForMessage<T extends Protocol.WorkerToUiMsgType['type']>(
  transport: WorkerTransportInterface,
  type: T,
  match: (msg: Extract<Protocol.WorkerToUiMsgType, { 'type': T }>) => boolean,
  timeoutMs: number
): Promise<Extract<Protocol.WorkerToUiMsgType, { 'type': T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`waitForMessage: timed out waiting for type=${type}`));
    }, timeoutMs);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === type) {
        const typed = msg as Extract<Protocol.WorkerToUiMsgType, { 'type': T }>;
        if (match(typed)) {
          clearTimeout(timer);
          unsubscribe();
          resolve(typed);
        }
      }
    });
  });
}

// ── Ingest helper ─────────────────────────────────────────────────────────────

/**
 * Generate a seeded bundle and push each file through the worker's upload path.
 *
 * Awaits `embed:complete` after each upload (the worker's reify/embed/coref
 * completion signal). Handles low-confidence detections by auto-confirming the
 * detected model so ingest always proceeds.
 *
 * Uses a two-platform subset (everflow + meta) to keep the smoke test fast while
 * still exercising the real worker handlers. The workers' in-memory state
 * accumulates across calls — send a `clear` message between test suites that
 * require isolated state.
 */
export async function ingestBundle(
  transport: WorkerTransportInterface,
  opts: { readonly 'count': number; readonly 'seed': number }
): Promise<void> {
  const bundle = await Generators.generateBundle({
    'options': { 'count': opts.count, 'seed': opts.seed },
    // Two known-good platforms: deterministic detection, fast load+reify+embed
    'platforms': ['everflow', 'meta']
  });

  for (const exp of bundle) {
    const uploadId = `smoke-${exp.platform}-${opts.seed}`;
    const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(
          `ingestBundle: embed:complete timed out (120 s) for platform=${exp.platform}`
        ));
      }, 120_000);

      const unsubscribe = transport.onMessage((msg) => {
        // If detection confidence is below threshold, auto-confirm so ingest proceeds.
        if (
          msg.type === 'source:detected' &&
          msg.uploadId === uploadId &&
          !msg.autoProceeded
        ) {
          transport.send({
            'model': msg.detectedModel,
            'type': 'confirm-source',
            'uploadId': uploadId
          });
        }

        if (msg.type === 'embed:complete') {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        }
      });

      transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
    });
  }
}

// ── Query client convenience ──────────────────────────────────────────────────

/**
 * Wrap the given transport in a real WorkerQueryClient (promisified request/response).
 */
export function buildQueryClient(transport: WorkerTransportInterface): WorkerQueryClient {
  return new WorkerQueryClient(transport);
}

// ── Ingest-with-pockets helper ────────────────────────────────────────────────

/**
 * Ingest a seeded bundle and capture every `aggregate:delta` pocket emitted by
 * the worker during the cycle. Returns the final merged pocket list (keyed by
 * pocketId so only the latest value per pocket is returned).
 *
 * Subscribes to `aggregate:delta` before calling `ingestBundle` so no messages
 * are missed. Unsubscribes cleanly whether ingest succeeds or throws.
 */
export async function ingestBundleWithPockets(
  transport: WorkerTransportInterface,
  opts: { readonly 'count': number; readonly 'seed': number }
): Promise<Protocol.GeoSegmentMetricsType[]> {
  const pocketMap = new Map<string, Protocol.GeoSegmentMetricsType>();

  const unsubscribe = transport.onMessage((msg) => {
    if (msg.type === 'aggregate:delta') {
      for (const pocket of msg.pockets) {
        pocketMap.set(pocket.pocketId, pocket);
      }
    }
  });

  try {
    await ingestBundle(transport, opts);
  } finally {
    unsubscribe();
  }

  return [...pocketMap.values()];
}

// ── Reject-producing ingest helper ────────────────────────────────────────────

/**
 * Ingest a seeded bundle that is known to produce reject records in the
 * dead-letter graph. The standard ingest pipeline rejects a subset of records
 * in the reify stage (records missing mandatory geo or identity fields);
 * those rejects are written to the dead-letter graph by `RejectsGraph.write`.
 *
 * Uses a distinct seed from the module-level bundle so state accumulates
 * additively rather than depending on a prior call order.
 */
export async function ingestRejectProducingData(
  transport: WorkerTransportInterface
): Promise<void> {
  // Seed 7777 produces its own reject cohort in the reify stage — separate
  // from the module-level seed=1337 bundle so results are additive.
  await ingestBundle(transport, { 'count': 100, 'seed': 7777 });
}

// ── Clear helper ──────────────────────────────────────────────────────────────

/**
 * Send a `clear` message and wait for the worker to respond with `cleared`.
 * Use between test suites that require isolated worker state.
 *
 * Times out after 30 seconds.
 */
export async function sendClear(transport: WorkerTransportInterface): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('sendClear: timed out after 30 s waiting for cleared'));
    }, 30_000);

    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'cleared') {
        clearTimeout(timer);
        unsubscribe();
        resolve();
      }
    });

    transport.send({ 'type': 'clear' });
  });
}
