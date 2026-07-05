import { FinalizeDerivedStateJob } from './FinalizeDerivedStateJob.js';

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

function resolveWorkerCtor(): WorkerCtorType | null {
  const globalValue = globalThis as unknown as { 'Worker'?: unknown };
  if (typeof globalValue.Worker !== 'function') {
    return null;
  }
  return globalValue.Worker as WorkerCtorType;
}

async function resolveWorkerUrl(): Promise<string> {
  finalizeDerivedStateWorkerUrlPromise ??= import('./FinalizeDerivedStateWorker.ts?worker&url').then(({ default: workerUrl }) => {
    return workerUrl;
  });
  return await finalizeDerivedStateWorkerUrlPromise;
}

class FinalizeDerivedStateWorkerPool {
  readonly #idle: WorkerLikeType[] = [];
  readonly #WorkerCtor: WorkerCtorType;
  readonly #maxWorkers: number;
  #created = 0;
  readonly #waiters: ((worker: WorkerLikeType) => void)[] = [];

  constructor(WorkerCtor: WorkerCtorType, maxWorkers: number) {
    this.#WorkerCtor = WorkerCtor;
    this.#maxWorkers = maxWorkers;
  }

  async #spawn(): Promise<WorkerLikeType> {
    const workerUrl = await resolveWorkerUrl();
    return new this.#WorkerCtor(
      new URL(workerUrl, import.meta.url),
      { 'type': 'module' }
    );
  }

  async #acquire(): Promise<WorkerLikeType> {
    const idleWorker = this.#idle.pop();
    if (idleWorker !== undefined) {
      return idleWorker;
    }
    if (this.#created < this.#maxWorkers) {
      this.#created += 1;
      try {
        return await this.#spawn();
      } catch (error) {
        this.#created -= 1;
        throw error;
      }
    }
    return await new Promise<WorkerLikeType>((resolve) => {
      this.#waiters.push(resolve);
    });
  }

  #release(worker: WorkerLikeType): void {
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      waiter(worker);
      return;
    }
    this.#idle.push(worker);
  }

  #discard(worker: WorkerLikeType): void {
    worker.terminate();
    this.#created = Math.max(0, this.#created - 1);
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      void this.#acquire().then(waiter);
    }
  }

  async run(request: FinalizeDerivedStateRequestType): Promise<FinalizeDerivedStateResponseType> {
    const worker = await this.#acquire();
    return await new Promise<FinalizeDerivedStateResponseType>((resolve, reject) => {
      let settled = false;
      const settleSuccess = (response: FinalizeDerivedStateResponseType): void => {
        if (settled) {
          return;
        }
        settled = true;
        worker.onmessage = null;
        worker.onerror = null;
        this.#release(worker);
        resolve(response);
      };
      const settleFailure = (error: unknown): void => {
        if (settled) {
          return;
        }
        settled = true;
        worker.onmessage = null;
        worker.onerror = null;
        this.#discard(worker);
        reject(error);
      };
      worker.onerror = (event) => {
        settleFailure(event);
      };
      worker.onmessage = (event) => {
        settleSuccess(event.data);
      };
      worker.postMessage(request);
    });
  }
}

let finalizeDerivedStateWorkerPool: FinalizeDerivedStateWorkerPool | null = null;

function resolveWorkerPool(): FinalizeDerivedStateWorkerPool | null {
  const WorkerCtor = resolveWorkerCtor();
  if (WorkerCtor === null) {
    return null;
  }
  finalizeDerivedStateWorkerPool ??= new FinalizeDerivedStateWorkerPool(WorkerCtor, 2);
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
