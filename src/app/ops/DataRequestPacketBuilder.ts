/**
 * DataRequestPacketBuilder — operational packets for resolving missing data surfaces.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { Protocol } from '../worker/protocol.js';

import { Humanize } from '../vocab/Humanize.js';
import { ProfitActions } from './ProfitActions.js';
import { ProfitGraphPaths } from './ProfitGraphPaths.js';

export class DataRequestPacketBuilder {
  static request(
    gap: DataGap.Type,
    pocket: Protocol.GeoSegmentMetricsType | undefined,
    drilldownConfig: DrillDownConfig.Type,
    drilldownScope: Protocol.DrilldownScopeType | null,
    groupBy: readonly string[]
  ): Record<string, unknown> {
    const action = pocket === undefined ? null : ProfitActions.of(pocket);
    const metricTable = DataRequestPacketBuilder.metricTable(gap, pocket);
    return {
      'campaignIds': pocket?.campaignIds ?? [],
      'confidence': action?.confidence ?? pocket?.score ?? null,
      'decisionUnlocked': gap.decisionUnlocked ?? null,
      'drilldownConfig': drilldownConfig,
      'drilldownScope': drilldownScope,
      'expectedImpact': action?.expectedImpact ?? null,
      'expectedValue': gap.expectedValue ?? null,
      'graphPaths': pocket === undefined ? [] : ProfitGraphPaths.forPocket(pocket),
      'groupBy': groupBy,
      'metricTable': metricTable,
      'missingSignal': gap.signal,
      'missingSignals': [gap.signal],
      'packetType': 'dataRequestPacket',
      'pocket': pocket ?? null,
      'pocketId': gap.pocketId,
      'reason': gap.reason,
      'recommendation': action,
      'requestedDataSurface': Humanize.label(gap.signal),
      'sampleIris': pocket?.sampleIris ?? [],
      'scopeGroupBy': groupBy,
      'sourceRows': pocket?.sourceRows ?? [],
      'spendAtRisk': gap.spendAtRisk ?? null,
      'summaryRecommendation': DataRequestPacketBuilder.summary(gap)
    };
  }

  static serialize(
    gap: DataGap.Type,
    pocket: Protocol.GeoSegmentMetricsType | undefined,
    drilldownConfig: DrillDownConfig.Type,
    drilldownScope: Protocol.DrilldownScopeType | null,
    groupBy: readonly string[]
  ): string {
    const result = JSON.stringify(DataRequestPacketBuilder.request(gap, pocket, drilldownConfig, drilldownScope, groupBy));
    return result;
  }

  private static metricTable(gap: DataGap.Type, pocket: Protocol.GeoSegmentMetricsType | undefined): readonly Record<string, number | string | null>[] {
    const metrics = pocket?.profitMetrics;
    return [
      { 'metric': 'missingSignal', 'value': gap.signal },
      { 'metric': 'expectedValue', 'value': gap.expectedValue ?? null },
      { 'metric': 'spendAtRisk', 'value': gap.spendAtRisk ?? null },
      { 'metric': 'pocketScore', 'value': pocket?.score ?? null },
      { 'metric': 'spend', 'value': metrics?.spend ?? null },
      { 'metric': 'revenue', 'value': metrics?.revenue ?? null },
      { 'metric': 'margin', 'value': metrics?.margin ?? null },
      { 'metric': 'truthGapRate', 'value': metrics?.truthGapRate ?? null },
      { 'metric': 'rejectionRate', 'value': metrics?.rejectionRate ?? null },
      { 'metric': 'duplicateRate', 'value': metrics?.duplicateRate ?? null },
      { 'metric': 'suppressionRate', 'value': metrics?.suppressionRate ?? null }
    ];
  }

  private static summary(gap: DataGap.Type): string {
    const surface = Humanize.label(gap.signal);
    const decision = gap.decisionUnlocked ?? 'resolve the blocked profit decision';
    return `Upload or connect ${surface} for ${gap.pocketId}; unlocks ${decision}.`;
  }
}
