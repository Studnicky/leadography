import type { Protocol } from '../app/worker/protocol.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

type PocketClicksType = {
  'clicks': number;
  'pocketId': string;
};

type PairCandidateType = {
  'aPocketId': string;
  'bPocketId': string;
  'weight': number;
};

type BuildArgsType = {
  'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  'maxAssociations': number;
  'maxPairsPerCampaign': number;
  'maxPocketsPerCampaign': number;
};

type BuildResultType = {
  'associations': Protocol.ArcAssociationType[];
  'summary': Protocol.ArcAssociationSummaryType;
};

function pairCount(size: number): number {
  return size < 2 ? 0 : (size * (size - 1)) / 2;
}

function pairKeyOf(aPocketId: string, bPocketId: string): string {
  return aPocketId < bPocketId ? `${aPocketId}\u0000${bPocketId}` : `${bPocketId}\u0000${aPocketId}`;
}

function orderedPairOf(aPocketId: string, bPocketId: string, weight: number): PairCandidateType {
  return aPocketId < bPocketId
    ? { 'aPocketId': aPocketId, 'bPocketId': bPocketId, 'weight': weight }
    : { 'aPocketId': bPocketId, 'bPocketId': aPocketId, 'weight': weight };
}

function comparePocketClicks(left: PocketClicksType, right: PocketClicksType): number {
  const clickDiff = right.clicks - left.clicks;
  return clickDiff === 0 ? left.pocketId.localeCompare(right.pocketId) : clickDiff;
}

function compareAssociations(left: Protocol.ArcAssociationType, right: Protocol.ArcAssociationType): number {
  const weightDiff = right.weight - left.weight;
  if (weightDiff !== 0) { return weightDiff; }
  const leftKey = `${left.aPocketId}\u0000${left.bPocketId}`;
  const rightKey = `${right.aPocketId}\u0000${right.bPocketId}`;
  return leftKey.localeCompare(rightKey);
}

function campaignMapOf(
  campaignCellClicks: GeoSegmentMetrics.CampaignAccumulatorsType['campaignCellClicks']
): Map<string, PocketClicksType[]> {
  const campaigns = new Map<string, PocketClicksType[]>();
  for (const [pocketId, clicksByCampaign] of Object.entries(campaignCellClicks)) {
    for (const [campaignId, clicks] of Object.entries(clicksByCampaign)) {
      if (!Number.isFinite(clicks) || clicks <= 0) { continue; }
      const entries = campaigns.get(campaignId) ?? [];
      entries.push({ 'clicks': clicks, 'pocketId': pocketId });
      campaigns.set(campaignId, entries);
    }
  }
  return campaigns;
}

function campaignPairCandidates(entries: readonly PocketClicksType[], maxPairs: number): PairCandidateType[] {
  const pairs: PairCandidateType[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    if (a === undefined) { continue; }
    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      if (b === undefined) { continue; }
      pairs.push(orderedPairOf(a.pocketId, b.pocketId, Math.min(a.clicks, b.clicks)));
    }
  }
  if (pairs.length <= maxPairs) { return pairs; }
  return pairs.sort(compareAssociations).slice(0, maxPairs);
}

export class ArcAssociationIndex {
  static build(args: BuildArgsType): BuildResultType {
    const associationsByPair = new Map<string, Protocol.ArcAssociationType>();
    let candidateCount = 0;
    let omittedCandidateCount = 0;
    let truncatedCampaignCount = 0;

    for (const entries of campaignMapOf(args.campaignAcc.campaignCellClicks).values()) {
      if (entries.length < 2) { continue; }
      const sortedEntries = entries.sort(comparePocketClicks);
      const totalCampaignPairs = pairCount(sortedEntries.length);
      const limitedEntries = sortedEntries.slice(0, args.maxPocketsPerCampaign);
      const limitedPocketPairs = pairCount(limitedEntries.length);
      if (sortedEntries.length > limitedEntries.length) {
        truncatedCampaignCount += 1;
        omittedCandidateCount += totalCampaignPairs - limitedPocketPairs;
      }

      const candidates = campaignPairCandidates(limitedEntries, args.maxPairsPerCampaign);
      candidateCount += candidates.length;
      omittedCandidateCount += limitedPocketPairs - candidates.length;
      for (const candidate of candidates) {
        const pairKey = pairKeyOf(candidate.aPocketId, candidate.bPocketId);
        const existing = associationsByPair.get(pairKey);
        if (existing === undefined) {
          associationsByPair.set(pairKey, { ...candidate });
          continue;
        }
        existing.weight += candidate.weight;
      }
    }

    const rankedAssociations = [...associationsByPair.values()].sort(compareAssociations);
    const associations = rankedAssociations.slice(0, args.maxAssociations);
    const globalOmittedCount = Math.max(0, rankedAssociations.length - associations.length);
    const totalOmittedCandidateCount = omittedCandidateCount + globalOmittedCount;

    return {
      'associations': associations,
      'summary': {
        'candidateCount': candidateCount + omittedCandidateCount,
        'maxAssociations': args.maxAssociations,
        'maxPairsPerCampaign': args.maxPairsPerCampaign,
        'maxPocketsPerCampaign': args.maxPocketsPerCampaign,
        'omittedCandidateCount': totalOmittedCandidateCount,
        'returned': associations.length,
        'truncatedCampaignCount': truncatedCampaignCount
      }
    };
  }
}
