import type { SourcePayload } from '../dags/state/SourcePayload.js';

import { ParseUploadJob } from './ParseUploadJob.js';
import { GenericWorkerPool } from './shared/GenericWorkerPool.js';
import { resolveWorkerCtor } from './shared/resolveWorkerCtor.js';

type ParseUploadRequestType = Parameters<typeof ParseUploadJob.run>[0];
type ParseUploadResponseType = Awaited<ReturnType<typeof ParseUploadJob.run>>;

type ParseUploadWorkerLikeType = {
  'onerror': ((event: unknown) => void) | null;
  'onmessage': ((event: { 'data': ParseUploadResponseType }) => void) | null;
  postMessage(message: ParseUploadRequestType): void;
  terminate(): void;
};

type ParseUploadWorkerCtorType = new (url: URL, options: { 'type': 'module' }) => ParseUploadWorkerLikeType;

let parseUploadWorkerUrlPromise: Promise<string> | null = null;

class Parallelism {
  static compute(): number {
    const globalValue = globalThis as unknown as {
      'navigator'?: { 'hardwareConcurrency'?: number } | null;
    };
    if (typeof globalValue.navigator !== 'object' || globalValue.navigator === null) {
      return 2;
    }
    const cpus = typeof globalValue.navigator.hardwareConcurrency === 'number'
      ? globalValue.navigator.hardwareConcurrency
      : 2;
    return Math.min(4, Math.max(2, Math.floor(cpus / 2)));
  }
}

class WorkerUrl {
  static async resolve(): Promise<string> {
    parseUploadWorkerUrlPromise ??= import('./ParseUploadWorker.ts?worker&url').then(({ 'default': workerUrl }) => {
      const result = workerUrl;
      return result;
    });
    return await parseUploadWorkerUrlPromise;
  }
}

type ParseUploadWorkerPoolType = GenericWorkerPool<
  ParseUploadWorkerLikeType,
  ParseUploadRequestType,
  ParseUploadResponseType
>;

let parseUploadWorkerPool: ParseUploadWorkerPoolType | null = null;

class WorkerPool {
  static resolve(): ParseUploadWorkerPoolType | null {
    const WorkerCtor = resolveWorkerCtor<ParseUploadWorkerCtorType>();
    if (WorkerCtor === null) {
      return null;
    }
    parseUploadWorkerPool ??= new GenericWorkerPool(async () => {
      const workerUrl = await WorkerUrl.resolve();
      return new WorkerCtor(
        new URL(workerUrl, import.meta.url),
        { 'type': 'module' }
      );
    }, Parallelism.compute());
    return parseUploadWorkerPool;
  }
}

export class ParallelUploadParser {
  /**
   * Every upload runs through the pool when a worker is available — unlike
   * `ParallelPocketRescorer`, there is no "small input, skip the worker" case:
   * even a modest CSV benefits from not blocking the main worker's event loop
   * during a synchronous `Papa.parse` call.
   *
   * Falls back to running `ParseUploadJob.run()` inline when: no `Worker`
   * global is available (Node/SSR/test context); `source.source` is not a
   * `Blob` (an `AsyncIterable` cannot cross a `postMessage` structured-clone
   * boundary); or the pool throws for any other reason.
   */
  static async parse(source: SourcePayload.Type): Promise<ParseUploadResponseType> {
    if (!(source.source instanceof Blob)) {
      return await ParseUploadJob.run(source);
    }

    const workerPool = WorkerPool.resolve();
    if (workerPool === null) {
      return await ParseUploadJob.run(source);
    }

    try {
      return await workerPool.run(source);
    } catch {
      return await ParseUploadJob.run(source);
    }
  }
}
