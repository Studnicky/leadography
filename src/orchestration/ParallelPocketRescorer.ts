import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { SpendAttribution } from '../scoring/SpendAttribution.js';

import { PocketRescoreJob } from './PocketRescoreJob.js';

type PocketRescoreRequestType = Parameters<typeof PocketRescoreJob.run>[0];
type PocketRescoreResponseType = ReturnType<typeof PocketRescoreJob.run>;

type PocketRescoreWorkerLikeType = {
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { 'data': PocketRescoreResponseType }) => void) | null;
  postMessage(message: PocketRescoreRequestType): void;
  terminate(): void;
};

type PocketRescoreWorkerCtorType = new (url: URL, options: { 'type': 'module' }) => PocketRescoreWorkerLikeType;

let pocketRescoreWorkerUrlPromise: Promise<string> | null = null;

function resolveWorkerCtor(): PocketRescoreWorkerCtorType | null {
  const globalValue = globalThis as unknown as { 'Worker'?: unknown };
  if (typeof globalValue.Worker !== 'function') {
    return null;
  }
  return globalValue.Worker as PocketRescoreWorkerCtorType;
}

function computeParallelism(): number {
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

async function resolveWorkerUrl(): Promise<string> {
  pocketRescoreWorkerUrlPromise ??= import('./PocketRescoreWorker.ts?worker&url').then(({ default: workerUrl }) => {
    return workerUrl;
  });
  return await pocketRescoreWorkerUrlPromise;
}

function splitPocketIds(pocketIds: readonly string[], chunkCount: number): string[][] {
  const size = Math.max(1, Math.ceil(pocketIds.length / chunkCount));
  const chunks: string[][] = [];
  for (let index = 0; index < pocketIds.length; index += size) {
    chunks.push(pocketIds.slice(index, index + size));
  }
  return chunks;
}

function pickMetrics(
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: readonly string[]
): GeoSegmentMetrics.FoldAccumulatorType {
  const subset: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const pocketId of pocketIds) {
    const bucket = metrics[pocketId];
    if (bucket !== undefined) {
      subset[pocketId] = bucket;
    }
  }
  return subset;
}

function sliceCampaignAcc(
  campaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType,
  campaignTotalClicks: SpendAttribution.CampaignTotalClicksType,
  pocketIds: readonly string[]
): {
    readonly 'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
    readonly 'campaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
  } {
  const chunkCampaignSpend: GeoSegmentMetrics.CampaignAccumulatorsType['campaignSpend'] = {};
  const chunkCampaignCellClicks: GeoSegmentMetrics.CampaignAccumulatorsType['campaignCellClicks'] = {};
  const chunkCampaignTotalClicks: SpendAttribution.CampaignTotalClicksType = {};
  const chunkCampaignIds = new Set<string>();

  for (const pocketId of pocketIds) {
    const clickMap = campaignAcc.campaignCellClicks[pocketId];
    if (clickMap === undefined) {
      continue;
    }
    chunkCampaignCellClicks[pocketId] = clickMap;
    for (const campaignId of Object.keys(clickMap)) {
      chunkCampaignIds.add(campaignId);
    }
  }

  for (const campaignId of chunkCampaignIds) {
    const spend = campaignAcc.campaignSpend[campaignId];
    if (spend !== undefined) {
      chunkCampaignSpend[campaignId] = spend;
    }
    const totalClicks = campaignTotalClicks[campaignId];
    if (totalClicks !== undefined) {
      chunkCampaignTotalClicks[campaignId] = totalClicks;
    }
  }

  return {
    'campaignAcc': {
      'campaignCellClicks': chunkCampaignCellClicks,
      'campaignSpend': chunkCampaignSpend
    },
    'campaignTotalClicks': chunkCampaignTotalClicks
  };
}

class PocketRescoreWorkerPool {
  readonly #idle: PocketRescoreWorkerLikeType[] = [];
  readonly #WorkerCtor: PocketRescoreWorkerCtorType;
  readonly #maxWorkers: number;
  #created = 0;
  readonly #waiters: ((worker: PocketRescoreWorkerLikeType) => void)[] = [];

  constructor(WorkerCtor: PocketRescoreWorkerCtorType, maxWorkers: number) {
    this.#WorkerCtor = WorkerCtor;
    this.#maxWorkers = maxWorkers;
  }

  async #spawn(): Promise<PocketRescoreWorkerLikeType> {
    const workerUrl = await resolveWorkerUrl();
    return new this.#WorkerCtor(
      new URL(workerUrl, import.meta.url),
      { 'type': 'module' }
    );
  }

  async #acquire(): Promise<PocketRescoreWorkerLikeType> {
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
    return await new Promise<PocketRescoreWorkerLikeType>((resolve) => {
      this.#waiters.push(resolve);
    });
  }

  #release(worker: PocketRescoreWorkerLikeType): void {
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      waiter(worker);
      return;
    }
    this.#idle.push(worker);
  }

  #discard(worker: PocketRescoreWorkerLikeType): void {
    worker.terminate();
    this.#created = Math.max(0, this.#created - 1);
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) {
      void this.#acquire().then(waiter);
    }
  }

  async run(request: PocketRescoreRequestType): Promise<PocketRescoreResponseType> {
    const worker = await this.#acquire();
    return await new Promise<PocketRescoreResponseType>((resolve, reject) => {
      let settled = false;
      const settleSuccess = (response: PocketRescoreResponseType): void => {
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

let pocketRescoreWorkerPool: PocketRescoreWorkerPool | null = null;

function resolveWorkerPool(): PocketRescoreWorkerPool | null {
  const WorkerCtor = resolveWorkerCtor();
  if (WorkerCtor === null) {
    return null;
  }
  pocketRescoreWorkerPool ??= new PocketRescoreWorkerPool(WorkerCtor, computeParallelism());
  return pocketRescoreWorkerPool;
}

export class ParallelPocketRescorer {
  static async rescore(
    metrics: GeoSegmentMetrics.FoldAccumulatorType,
    campaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType,
    campaignTotalClicks: SpendAttribution.CampaignTotalClicksType,
    config: ConfigEntity.Type,
    pocketIds: ReadonlySet<string>
  ): Promise<string[]> {
    const orderedPocketIds = [...pocketIds];
    if (orderedPocketIds.length <= 256) {
      return [...PocketRescoreJob.run({
        'campaignAcc': campaignAcc,
        'campaignTotalClicks': campaignTotalClicks,
        'config': config,
        'metrics': metrics,
        'pocketIds': orderedPocketIds
      }).changedPocketIds];
    }

    const workerPool = resolveWorkerPool();
    if (workerPool === null) {
      return [...PocketRescoreJob.run({
        'campaignAcc': campaignAcc,
        'campaignTotalClicks': campaignTotalClicks,
        'config': config,
        'metrics': metrics,
        'pocketIds': orderedPocketIds
      }).changedPocketIds];
    }

    const chunkCount = Math.min(computeParallelism(), orderedPocketIds.length);
    const chunks = splitPocketIds(orderedPocketIds, chunkCount);

    try {
      const results = await Promise.all(chunks.map(async (chunk) => {
        const chunkCampaignState = sliceCampaignAcc(campaignAcc, campaignTotalClicks, chunk);
        return await workerPool.run({
          'campaignAcc': chunkCampaignState.campaignAcc,
          'campaignTotalClicks': chunkCampaignState.campaignTotalClicks,
          'config': config,
          'metrics': pickMetrics(metrics, chunk),
          'pocketIds': chunk
        });
      }));

      const changedPocketIds: string[] = [];
      for (const result of results) {
        Object.assign(metrics, result.metrics);
        changedPocketIds.push(...result.changedPocketIds);
      }
      return changedPocketIds;
    } catch {
      return [...PocketRescoreJob.run({
        'campaignAcc': campaignAcc,
        'campaignTotalClicks': campaignTotalClicks,
        'config': config,
        'metrics': metrics,
        'pocketIds': orderedPocketIds
      }).changedPocketIds];
    }
  }
}
