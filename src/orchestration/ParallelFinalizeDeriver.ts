import { FinalizeDerivedStateJob } from './FinalizeDerivedStateJob.js';
import { resolveWorkerCtor } from './resolveWorkerCtor.js';
import { WorkerPool } from './WorkerPool.js';

type FinalizeDerivedStateRequestType = Parameters<typeof FinalizeDerivedStateJob.profile>[0];
type FinalizeDerivedStateResponseType = ReturnType<typeof FinalizeDerivedStateJob.profile>;

type WorkerLikeType = {
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { 'data': FinalizeDerivedStateResponseType }) => void) | null;
  postMessage(message: FinalizeDerivedStateRequestType): void;
  terminate(): void;
};

type WorkerCtorType = new (url: URL, options: { 'type': 'module' }) => WorkerLikeType;
let finalizeDerivedStateWorkerUrlPromise: Promise<string> | null = null;

async function resolveWorkerUrl(): Promise<string> {
  finalizeDerivedStateWorkerUrlPromise ??= import('./FinalizeDerivedStateWorker.ts?worker&url').then(({ default: workerUrl }) => {
    return workerUrl;
  });
  return await finalizeDerivedStateWorkerUrlPromise;
}

type FinalizeDerivedStateWorkerPoolType = WorkerPool<
  FinalizeDerivedStateRequestType,
  FinalizeDerivedStateResponseType,
  WorkerLikeType
>;

let finalizeDerivedStateWorkerPool: FinalizeDerivedStateWorkerPoolType | null = null;

function resolveWorkerPool(): FinalizeDerivedStateWorkerPoolType | null {
  const WorkerCtor = resolveWorkerCtor<WorkerCtorType>();
  if (WorkerCtor === null) {
    return null;
  }
  finalizeDerivedStateWorkerPool ??= new WorkerPool<
    FinalizeDerivedStateRequestType,
    FinalizeDerivedStateResponseType,
    WorkerLikeType
  >(
    async () => {
      const workerUrl = await resolveWorkerUrl();
      return new WorkerCtor(
        new URL(workerUrl, import.meta.url),
        { 'type': 'module' }
      );
    },
    2
  );
  return finalizeDerivedStateWorkerPool;
}

export class ParallelFinalizeDeriver {
  static async derive(request: FinalizeDerivedStateRequestType): Promise<FinalizeDerivedStateResponseType> {
    const workerPool = resolveWorkerPool();
    if (workerPool === null) {
      return FinalizeDerivedStateJob.profile(request);
    }
    return await workerPool.run(request).catch(() => {
      return FinalizeDerivedStateJob.profile(request);
    });
  }
}
