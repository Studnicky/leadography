/**
 * MyrmMemoryPreference — persists MYRM's bounded recall state in localStorage.
 *
 * @module
 */

import type { MyrmMemoryType } from '../myrm/MyrmMemoryType.js';
import type { StoreListenerType } from './StoreListenerType.js';

import { MyrmMemory } from '../myrm/MyrmMemory.js';
import { RollingDurableKvStore } from './RollingDurableKvStore.js';
import { StorageKeys } from './StorageKeys.js';

const _store = new RollingDurableKvStore<MyrmMemoryType>({
  'defaultValue': MyrmMemory.empty(),
  'key': StorageKeys.MYRM_MEMORY,
  'normalize': MyrmMemory.normalize
});

export class MyrmMemoryPreference {
  static load(): MyrmMemoryType {
    const result = _store.get();
    return result;
  }

  static save(memory: MyrmMemoryType): void {
    _store.set(MyrmMemory.trim(memory));
  }

  static update(updater: (memory: MyrmMemoryType) => MyrmMemoryType): MyrmMemoryType {
    const result = _store.update((memory) => { const result = MyrmMemory.trim(updater(memory));
      return result; });
    return result;
  }

  static configureMaxEntries(maxEntries: number): MyrmMemoryType {
    const result = MyrmMemoryPreference.update((memory) => { const result = MyrmMemory.configure(memory, maxEntries);
      return result; });
    return result;
  }

  static setEnabled(enabled: boolean): MyrmMemoryType {
    const result = MyrmMemoryPreference.update((memory) => { const result = MyrmMemory.setEnabled(memory, enabled);
      return result; });
    return result;
  }

  static clearEntries(): MyrmMemoryType {
    const result = MyrmMemoryPreference.update((memory) => { const result = MyrmMemory.clearEntries(memory);
      return result; });
    return result;
  }

  static clear(): void {
    _store.clear(MyrmMemory.empty());
  }

  static async drain(): Promise<void> {
    await _store.drain();
  }

  static subscribe(listener: StoreListenerType<MyrmMemoryType>): () => void {
    listener({ 'type': 'set', 'value': _store.get() });
    return () => {};
  }
}
