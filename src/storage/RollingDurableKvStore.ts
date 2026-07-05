/**
 * RollingDurableKvStore — localStorage-backed rolling key/value queues.
 *
 * Writes are serialized through substrate's BusQueue so persistence happens in
 * FIFO mutation order while callers keep a synchronous in-memory view.
 *
 * @module
 */

import { BusQueue } from '@studnicky/event-bus';

import { PersistedStore } from './PersistedStore.js';

type RollingDurableKvStoreOptionsType<T> = {
  readonly 'defaultValue': T;
  readonly 'key': string;
  readonly 'normalize': (raw: unknown) => T;
};

export class RollingDurableKvStore<T> {
  readonly #store: PersistedStore<unknown>;
  readonly #queue: BusQueue<T | null>;
  #current: T;

  constructor(options: RollingDurableKvStoreOptionsType<T>) {
    this.#store = new PersistedStore<unknown>(options.key);
    this.#current = options.normalize(this.#store.get() ?? options.defaultValue);
    this.#queue = BusQueue.create<T | null>({
      'handler': (value): Promise<void> => {
        if (value === null) {
          this.#store.clear();
        } else {
          this.#store.set(value);
        }
        return Promise.resolve();
      },
      'highWaterMark': 20
    });
  }

  get(): T {
    return this.#current;
  }

  set(value: T): T {
    this.#current = value;
    void this.#queue.enqueue(value);
    return this.#current;
  }

  update(updater: (value: T) => T): T {
    const result = this.set(updater(this.#current));
    return result;
  }

  clear(defaultValue: T): T {
    this.#current = defaultValue;
    void this.#queue.enqueue(null);
    return this.#current;
  }

  async drain(): Promise<void> {
    await this.#queue.drain();
  }
}
