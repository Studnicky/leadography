type WorkerLikeType<TRequestType, TResponseType> = {
  'onerror': ((event: unknown) => void) | null;
  'onmessage': ((event: { 'data': TResponseType }) => void) | null;
  postMessage(message: TRequestType): void;
  terminate(): void;
};

export class GenericWorkerPool<
  TWorkerType extends WorkerLikeType<TRequestType, TResponseType>,
  TRequestType,
  TResponseType
> {
  readonly #idle: TWorkerType[] = [];
  readonly #spawn: () => Promise<TWorkerType>;
  readonly #maxWorkers: number;
  #created = 0;
  readonly #waiters: ((worker: TWorkerType) => void)[] = [];

  constructor(spawn: () => Promise<TWorkerType>, maxWorkers: number) {
    this.#spawn = spawn;
    this.#maxWorkers = maxWorkers;
  }

  async #acquire(): Promise<TWorkerType> {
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
    return await new Promise<TWorkerType>((resolve) => {
      this.#waiters.push(resolve);
    });
  }

  #release(worker: TWorkerType): void {
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      waiter(worker);
      return;
    }
    this.#idle.push(worker);
  }

  #discard(worker: TWorkerType): void {
    worker.terminate();
    this.#created = Math.max(0, this.#created - 1);
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      void this.#acquire().then(waiter);
    }
  }

  async run(request: TRequestType): Promise<TResponseType> {
    const worker = await this.#acquire();
    return await new Promise<TResponseType>((resolve, reject) => {
      let settled = false;
      const settleSuccess = (response: TResponseType): void => {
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
