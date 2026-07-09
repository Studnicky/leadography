import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { SpendAttribution } from '../scoring/SpendAttribution.js';

import { PocketRescoreJob } from './PocketRescoreJob.js';
import { resolveWorkerCtor } from './resolveWorkerCtor.js';
import { WorkerPool } from './WorkerPool.js';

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

type PocketRescoreWorkerPoolType = WorkerPool<
  PocketRescoreRequestType,
  PocketRescoreResponseType,
  PocketRescoreWorkerLikeType
>;

let pocketRescoreWorkerPool: PocketRescoreWorkerPoolType | null = null;

function resolveWorkerPool(): PocketRescoreWorkerPoolType | null {
  const WorkerCtor = resolveWorkerCtor<PocketRescoreWorkerCtorType>();
  if (WorkerCtor === null) {
    return null;
  }
  pocketRescoreWorkerPool ??= new WorkerPool<
    PocketRescoreRequestType,
    PocketRescoreResponseType,
    PocketRescoreWorkerLikeType
  >(
    async () => {
      const workerUrl = await resolveWorkerUrl();
      return new WorkerCtor(
        new URL(workerUrl, import.meta.url),
        { 'type': 'module' }
      );
    },
    computeParallelism()
  );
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
