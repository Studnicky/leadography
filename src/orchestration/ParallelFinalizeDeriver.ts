import { FinalizeDerivedStateJob } from './FinalizeDerivedStateJob.js';
import { GenericWorkerPool } from './shared/GenericWorkerPool.js';
import { Parallelism } from './shared/Parallelism.js';
import { resolveWorkerCtor } from './shared/resolveWorkerCtor.js';

type FinalizeDerivedStateRequestType = Parameters<typeof FinalizeDerivedStateJob.profile>[0];
type FinalizeDerivedStateResponseType = ReturnType<typeof FinalizeDerivedStateJob.profile>;

type WorkerLikeType = {
  'onerror': ((event: unknown) => void) | null;
  'onmessage': ((event: { 'data': FinalizeDerivedStateResponseType }) => void) | null;
  postMessage(message: FinalizeDerivedStateRequestType): void;
  terminate(): void;
};

type WorkerCtorType = new (url: URL, options: { 'type': 'module' }) => WorkerLikeType;
let finalizeDerivedStateWorkerUrlPromise: Promise<string> | null = null;

class WorkerUrl {
  static async resolve(): Promise<string> {
    finalizeDerivedStateWorkerUrlPromise ??= import('./FinalizeDerivedStateWorker.ts?worker&url').then(({ 'default': workerUrl }) => {
      const result = workerUrl;
      return result;
    });
    return await finalizeDerivedStateWorkerUrlPromise;
  }
}

type FinalizeDerivedStateWorkerPoolType = GenericWorkerPool<
  WorkerLikeType,
  FinalizeDerivedStateRequestType,
  FinalizeDerivedStateResponseType
>;

let finalizeDerivedStateWorkerPool: FinalizeDerivedStateWorkerPoolType | null = null;

class WorkerPool {
  static resolve(): FinalizeDerivedStateWorkerPoolType | null {
    const WorkerCtor = resolveWorkerCtor<WorkerCtorType>();
    if (WorkerCtor === null) {
      return null;
    }
    finalizeDerivedStateWorkerPool ??= new GenericWorkerPool(async () => {
      const workerUrl = await WorkerUrl.resolve();
      return new WorkerCtor(
        new URL(workerUrl, import.meta.url),
        { 'type': 'module' }
      );
    }, Parallelism.compute({ 'base': 2, 'max': 4 }));
    return finalizeDerivedStateWorkerPool;
  }
}

export class ParallelFinalizeDeriver {
  static async derive(request: FinalizeDerivedStateRequestType): Promise<FinalizeDerivedStateResponseType> {
    const workerPool = WorkerPool.resolve();
    if (workerPool === null) {
      return FinalizeDerivedStateJob.profile(request);
    }
    return await workerPool.run(request).catch(() => {
      const result = FinalizeDerivedStateJob.profile(request);
      return result;
    });
  }
}
