/**
 * WorkerPersistence — static utility for persisting and hydrating worker state.
 *
 * Encodes/decodes the four durable keys:
 *   - `worker:fold`    — GeoSegmentMetrics.FoldAccumulatorType (JSON)
 *   - `worker:graph`   — N-Quads string from TieredGraphStore.serializeHotToNQuads()
 *   - `worker:vec`     — VecStoreSnapshotType (JSON)
 *   - `worker:keyword` — MiniSearch index JSON (from MiniSearch.toJSON())
 *
 * Callers supply a `PersistenceStoreInterface` so the storage backend is
 * swappable (IndexedDB in browser, in-memory in tests).
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { VecStoreSnapshotType } from '../../semantic/types/VecStoreSnapshotType.js';
import type { PersistenceStoreInterface } from './PersistenceStoreInterface.js';

type HydrationResultType = {
  readonly 'graphNQuads': string;
  readonly 'keywordJson': string;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'vecSnapshot': VecStoreSnapshotType;
};

export class WorkerPersistence {
  static readonly KEYS = {
    'FOLD': 'worker:fold',
    'GRAPH': 'worker:graph',
    'KEYWORD': 'worker:keyword',
    'VEC': 'worker:vec'
  } as const;

  static async persist(
    store: PersistenceStoreInterface,
    metrics: GeoSegmentMetrics.FoldAccumulatorType,
    graphNQuads: string,
    vecSnapshot: VecStoreSnapshotType,
    keywordJson: string
  ): Promise<void> {
    await Promise.all([
      store.save(WorkerPersistence.KEYS.FOLD, JSON.stringify(metrics)),
      store.save(WorkerPersistence.KEYS.GRAPH, graphNQuads),
      store.save(WorkerPersistence.KEYS.VEC, JSON.stringify(vecSnapshot)),
      store.save(WorkerPersistence.KEYS.KEYWORD, keywordJson)
    ]);
  }

  static async hydrate(store: PersistenceStoreInterface): Promise<HydrationResultType | null> {
    const raw = await store.load(WorkerPersistence.KEYS.FOLD);
    if (raw === null) {
      return null;
    }
    const [graphNQuads, vecRaw, keywordJson] = await Promise.all([
      store.load(WorkerPersistence.KEYS.GRAPH),
      store.load(WorkerPersistence.KEYS.VEC),
      store.load(WorkerPersistence.KEYS.KEYWORD)
    ]);
    return {
      'graphNQuads': graphNQuads ?? '',
      'keywordJson': keywordJson ?? '{}',
      'metrics': JSON.parse(raw) as GeoSegmentMetrics.FoldAccumulatorType,
      'vecSnapshot': JSON.parse(vecRaw ?? '{"collections":{}}') as VecStoreSnapshotType
    };
  }

  static async clear(store: PersistenceStoreInterface): Promise<void> {
    await Promise.all(
      Object.values(WorkerPersistence.KEYS).map((k) => { const result = store.delete(k);
        return result; })
    );
  }
}
