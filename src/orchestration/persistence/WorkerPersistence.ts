/**
 * WorkerPersistence — static utility for persisting and hydrating worker state.
 *
 * Encodes/decodes the four durable keys:
 *   - `worker:fold`    — GeoSegmentMetrics.FoldAccumulatorType (JSON)
 *   - `worker:graph`   — N-Quads string from TieredGraphStore.serializeHotToNQuads()
 *   - `worker:vec`     — VecStoreSnapshotType (JSON)
 *   - `worker:keyword` — MiniSearch index JSON (from MiniSearch.toJSON())
 *   - `worker:meta`    — snapshot metadata with savedAt/expiresAt epoch ms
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

type PersistOptionsType = {
  readonly 'nowMs'?: number;
  readonly 'stateVersion'?: number;
};

type PersistedWorkerSnapshotType = {
  readonly 'graphNQuads': string;
  readonly 'keywordJson': string;
  readonly 'metricsJson': string;
  readonly 'vecJson': string;
};

type SnapshotMetadataType = {
  readonly 'expiresAt': number;
  readonly 'savedAt': number;
  readonly 'stateVersion'?: number;
};

export class WorkerPersistence {
  static readonly DEFAULT_SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000;

  static readonly KEYS = {
    'FOLD': 'worker:fold',
    'GRAPH': 'worker:graph',
    'KEYWORD': 'worker:keyword',
    'META': 'worker:meta',
    'VEC': 'worker:vec'
  } as const;

  static async persist(
    store: PersistenceStoreInterface,
    metrics: GeoSegmentMetrics.FoldAccumulatorType,
    graphNQuads: string,
    vecSnapshot: VecStoreSnapshotType,
    keywordJson: string,
    options?: PersistOptionsType
  ): Promise<void> {
    const snapshot: PersistedWorkerSnapshotType = {
      'graphNQuads': graphNQuads,
      'keywordJson': keywordJson,
      'metricsJson': JSON.stringify(metrics),
      'vecJson': JSON.stringify(vecSnapshot)
    };
    await WorkerPersistence.persistSnapshot(store, snapshot, options);
  }

  static async persistSnapshot(
    store: PersistenceStoreInterface,
    snapshot: PersistedWorkerSnapshotType,
    options?: PersistOptionsType
  ): Promise<void> {
    const savedAt = options?.nowMs ?? Date.now();
    const metadata: SnapshotMetadataType = {
      'expiresAt': savedAt + WorkerPersistence.DEFAULT_SNAPSHOT_TTL_MS,
      'savedAt': savedAt,
      ...(options?.stateVersion !== undefined ? { 'stateVersion': options.stateVersion } : {})
    };
    await Promise.all([
      store.save(WorkerPersistence.KEYS.FOLD, snapshot.metricsJson),
      store.save(WorkerPersistence.KEYS.GRAPH, snapshot.graphNQuads),
      store.save(WorkerPersistence.KEYS.META, JSON.stringify(metadata)),
      store.save(WorkerPersistence.KEYS.VEC, snapshot.vecJson),
      store.save(WorkerPersistence.KEYS.KEYWORD, snapshot.keywordJson)
    ]);
  }

  static async hydrate(store: PersistenceStoreInterface, options?: Pick<PersistOptionsType, 'nowMs'>): Promise<HydrationResultType | null> {
    const raw = await store.load(WorkerPersistence.KEYS.FOLD);
    if (raw === null) {
      return null;
    }
    const metadataRaw = await store.load(WorkerPersistence.KEYS.META);
    if (metadataRaw === null || WorkerPersistence.isExpired(metadataRaw, options?.nowMs ?? Date.now())) {
      await WorkerPersistence.clear(store);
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

  private static isExpired(raw: string, nowMs: number): boolean {
    try {
      const metadata = JSON.parse(raw) as Partial<SnapshotMetadataType>;
      if (
        typeof metadata.expiresAt !== 'number'
        || !Number.isFinite(metadata.expiresAt)
        || typeof metadata.savedAt !== 'number'
        || !Number.isFinite(metadata.savedAt)
      ) {
        return true;
      }
      return metadata.expiresAt <= nowMs;
    }
    catch {
      return true;
    }
  }

  static async clear(store: PersistenceStoreInterface): Promise<void> {
    await Promise.all(
      Object.values(WorkerPersistence.KEYS).map((k) => { const result = store.delete(k);
        return result; })
    );
  }
}
