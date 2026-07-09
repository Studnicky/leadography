export type WorkerLikeType<TRequest, TResponse> = {
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { 'data': TResponse }) => void) | null;
  postMessage(message: TRequest): void;
  terminate(): void;
};

export class WorkerPool<TRequest, TResponse, TWorkerLike extends WorkerLikeType<TRequest, TResponse>> {
  readonly #idle: TWorkerLike[] = [];
  readonly #spawnWorker: () => Promise<TWorkerLike>;
  readonly #maxWorkers: number;
  #created = 0;
  readonly #waiters: ((worker: TWorkerLike) => void)[] = [];

  constructor(spawnWorker: () => Promise<TWorkerLike>, maxWorkers: number) {
    this.#spawnWorker = spawnWorker;
    this.#maxWorkers = maxWorkers;
  }

  async #acquire(): Promise<TWorkerLike> {
    const idleWorker = this.#idle.pop();
    if (idleWorker !== undefined) {
      return idleWorker;
    }
    if (this.#created < this.#maxWorkers) {
      this.#created += 1;
      try {
        return await this.#spawnWorker();
      } catch (error) {
        this.#created -= 1;
        throw error;
      }
    }
    return await new Promise<TWorkerLike>((resolve) => {
      this.#waiters.push(resolve);
    });
  }

  #release(worker: TWorkerLike): void {
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      waiter(worker);
      return;
    }
    this.#idle.push(worker);
  }

  #discard(worker: TWorkerLike): void {
    worker.terminate();
    this.#created = Math.max(0, this.#created - 1);
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      void this.#acquire().then(waiter);
    }
  }

  async run(request: TRequest): Promise<TResponse> {
    const worker = await this.#acquire();
    return await new Promise<TResponse>((resolve, reject) => {
      let settled = false;
      const settleSuccess = (response: TResponse): void => {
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
