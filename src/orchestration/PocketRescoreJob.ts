import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { BucketScore } from '../scoring/BucketScore.js';
import { SpendAttribution } from '../scoring/SpendAttribution.js';

type PocketRescoreRequestType = {
  readonly 'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  readonly 'campaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
  readonly 'config': ConfigEntity.Type;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'pocketIds': readonly string[];
};

type PocketRescoreResponseType = {
  readonly 'changedPocketIds': readonly string[];
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
};

function sameSignalsBreakdown(
  left: GeoSegmentMetrics.SignalsBreakdownType | null,
  right: GeoSegmentMetrics.SignalsBreakdownType | null
): boolean {
  if (left === right) {
    return true;
  }
  if (left === null || right === null) {
    return false;
  }
  return left.cadence === right.cadence
    && left.contamination === right.contamination
    && left.delayedValue === right.delayedValue
    && left.monetization === right.monetization
    && left.platformTruth === right.platformTruth
    && left.suppression === right.suppression
    && left.validity === right.validity;
}

function sameMetrics(
  left: GeoSegmentMetrics.MetricsType,
  right: GeoSegmentMetrics.MetricsType
): boolean {
  return left.approvedLeadRate === right.approvedLeadRate
    && left.confidence === right.confidence
    && left.cpl === right.cpl
    && left.margin === right.margin
    && left.revenuePerLead === right.revenuePerLead
    && left.tier === right.tier
    && left.trafficQuality === right.trafficQuality
    && sameSignalsBreakdown(left.signals, right.signals);
}

export class PocketRescoreJob {
  static run(request: PocketRescoreRequestType): PocketRescoreResponseType {
    const changedPocketIds: string[] = [];

    for (const pocketId of request.pocketIds) {
      const bucket = request.metrics[pocketId];
      if (bucket === undefined) {
        continue;
      }
      const before = bucket.metrics;
      const attributed = SpendAttribution.attributeWithTotals(
        request.campaignAcc,
        request.campaignTotalClicks,
        pocketId
      );
      bucket.attributedSpend = attributed > 0 ? attributed : null;
      bucket.metrics = BucketScore.derive(bucket, {
        'signals': request.config.signals,
        'sourceEval': request.config.sourceEval,
        'tierThresholds': request.config.tierThresholds
      });
      if (!sameMetrics(bucket.metrics, before)) {
        changedPocketIds.push(pocketId);
      }
    }

    return {
      'changedPocketIds': changedPocketIds,
      'metrics': request.metrics
    };
  }
}
