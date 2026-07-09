import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { SpendAttribution } from '../scoring/SpendAttribution.js';

type CampaignStateSnapshotType = {
  readonly 'commitCampaignSpend': Readonly<Record<string, number>>;
  readonly 'commitCampaignToPocketIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'commitCampaignTotalClicks': Readonly<SpendAttribution.CampaignTotalClicksType>;
  readonly 'commitPocketToCampaignIds': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'impactedCampaignCellClicks': Readonly<Record<string, Record<string, number>>>;
  readonly 'impactedCampaignSpend': Readonly<Record<string, number>>;
  readonly 'impactedCampaignTotalClicks': Readonly<SpendAttribution.CampaignTotalClicksType>;
};

type CampaignDeltaSnapshotType = {
  readonly 'changedCampaignIds': readonly string[];
  readonly 'changedPocketIds': readonly string[];
};

type CampaignCommitPlanType = {
  readonly 'campaignAccUpdates': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'campaignToPocketIdsUpdates': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'campaignTotalClicksUpdates': SpendAttribution.CampaignTotalClicksType;
  readonly 'changedCampaignIds': ReadonlySet<string>;
  readonly 'changedPocketIds': ReadonlySet<string>;
  readonly 'impactedPocketIds': ReadonlySet<string>;
  readonly 'pocketToCampaignIdsUpdates': ReadonlyMap<string, ReadonlySet<string>>;
  readonly 'rescoreCampaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'rescoreCampaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
};

function buildCampaignCommitPlan(
  snapshot: CampaignStateSnapshotType,
  source: GeoSegmentMetrics.CampaignAccumulatorsType,
  delta: CampaignDeltaSnapshotType
): CampaignCommitPlanType {
  const changedCampaignIds = new Set(delta.changedCampaignIds);
  const changedPocketIds = new Set(delta.changedPocketIds);
  const nextPocketToCampaignIds = new Map(snapshot.commitPocketToCampaignIds);
  const nextCampaignSpend = { ...snapshot.commitCampaignSpend };
  const nextCampaignToPocketIds = new Map(snapshot.commitCampaignToPocketIds);
  const nextCampaignTotalClicks = { ...snapshot.commitCampaignTotalClicks };
  const nextRescoreCampaignCellClicks = { ...snapshot.impactedCampaignCellClicks };
  const nextRescoreCampaignSpend = { ...snapshot.impactedCampaignSpend };
  const nextRescoreCampaignTotalClicks = { ...snapshot.impactedCampaignTotalClicks };
  const impactedPocketIds = new Set<string>(Object.keys(snapshot.impactedCampaignCellClicks));

  for (const [campaignId, spend] of Object.entries(source.campaignSpend)) {
    if (spend === 0) {
      continue;
    }
    nextCampaignSpend[campaignId] = (nextCampaignSpend[campaignId] ?? 0) + spend;
    nextRescoreCampaignSpend[campaignId] = (nextRescoreCampaignSpend[campaignId] ?? 0) + spend;
  }

  for (const [bucketKey, clickMap] of Object.entries(source.campaignCellClicks)) {
    const nextPocketCampaignIds = new Set(nextPocketToCampaignIds.get(bucketKey) ?? []);
    const existing = { ...(nextRescoreCampaignCellClicks[bucketKey] ?? {}) };
    for (const [campaignId, clicks] of Object.entries(clickMap)) {
      if (clicks === 0) {
        continue;
      }
      nextPocketCampaignIds.add(campaignId);
      existing[campaignId] = (existing[campaignId] ?? 0) + clicks;
      nextCampaignTotalClicks[campaignId] = (nextCampaignTotalClicks[campaignId] ?? 0) + clicks;
      nextRescoreCampaignTotalClicks[campaignId] = (nextRescoreCampaignTotalClicks[campaignId] ?? 0) + clicks;
      const pocketIds = new Set(nextCampaignToPocketIds.get(campaignId) ?? []);
      pocketIds.add(bucketKey);
      nextCampaignToPocketIds.set(campaignId, pocketIds);
    }
    nextPocketToCampaignIds.set(bucketKey, nextPocketCampaignIds);
    nextRescoreCampaignCellClicks[bucketKey] = existing;
    impactedPocketIds.add(bucketKey);
  }

  for (const campaignId of changedCampaignIds) {
    const pocketIds = nextCampaignToPocketIds.get(campaignId);
    if (pocketIds === undefined) {
      continue;
    }
    for (const pocketId of pocketIds) {
      impactedPocketIds.add(pocketId);
    }
  }

  return {
    'campaignAccUpdates': {
      'campaignCellClicks': Object.fromEntries(
        Object.entries(source.campaignCellClicks).map(([pocketId, clickMap]) => {
          return [
            pocketId,
            { ...(snapshot.impactedCampaignCellClicks[pocketId] ?? {}), ...clickMap }
          ] as const;
        })
      ),
      'campaignSpend': nextCampaignSpend
    },
    'campaignToPocketIdsUpdates': nextCampaignToPocketIds,
    'campaignTotalClicksUpdates': nextCampaignTotalClicks,
    'changedCampaignIds': changedCampaignIds,
    'changedPocketIds': changedPocketIds,
    'impactedPocketIds': impactedPocketIds,
    'pocketToCampaignIdsUpdates': nextPocketToCampaignIds,
    'rescoreCampaignAcc': {
      'campaignCellClicks': nextRescoreCampaignCellClicks,
      'campaignSpend': nextRescoreCampaignSpend
    },
    'rescoreCampaignTotalClicks': nextRescoreCampaignTotalClicks
  };
}

export class CampaignCommitPlannerJob {
  static run(request: {
    readonly 'delta': CampaignDeltaSnapshotType;
    readonly 'snapshot': CampaignStateSnapshotType;
    readonly 'source': GeoSegmentMetrics.CampaignAccumulatorsType;
  }): CampaignCommitPlanType {
    const result = buildCampaignCommitPlan(request.snapshot, request.source, request.delta);
    return result;
  }
}
