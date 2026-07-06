/**
 * ProfitActionPacketBuilder — operational packets for cut, scale, and makegood handoffs.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { PocketLabel } from '../lib/PocketLabel.js';
import { BudgetActivationManifestBuilder } from './BudgetActivationManifestBuilder.js';
import { ProfitActions } from './ProfitActions.js';
import { ProfitGraphPaths } from './ProfitGraphPaths.js';

function formatCurrency(value: number): string {
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

export class ProfitActionPacketBuilder {
  static metricTable(pocket: Protocol.GeoSegmentMetricsType): Record<string, number | null> {
    const metrics = pocket.profitMetrics;
    return {
      'approvedLeadRate': metrics?.approvedLeadRate ?? null,
      'complaintRate': metrics?.complaintRate ?? null,
      'cpl': metrics?.cpl ?? null,
      'duplicateRate': metrics?.duplicateRate ?? null,
      'margin': metrics?.margin ?? null,
      'payout': metrics?.payout ?? null,
      'rejectionRate': metrics?.rejectionRate ?? null,
      'revenue': metrics?.revenue ?? null,
      'revenuePerLead': metrics?.revenuePerLead ?? null,
      'spend': metrics?.spend ?? null,
      'suppressionRate': metrics?.suppressionRate ?? null,
      'truthGapRate': metrics?.truthGapRate ?? null
    };
  }

  static actionPacket(
    pocket: Protocol.GeoSegmentMetricsType,
    drilldownConfig: DrillDownConfig.Type,
    drilldownScope: Protocol.DrilldownScopeType | null,
    groupBy: readonly string[],
    dataGaps: readonly DataGap.Type[],
    workflow: ProfitActionWorkflowEntryType | null,
    workflowAudit: readonly ProfitActionWorkflowAuditEntryType[]
  ): Record<string, unknown> {
    const action = ProfitActions.of(pocket);
    const audit = BudgetActivationManifestBuilder.workflowAudit(workflowAudit);
    return {
      'affectedSegment': ProfitActionPacketBuilder.segment(pocket),
      'confidence': action.confidence,
      'drilldownConfig': drilldownConfig,
      'drilldownScope': drilldownScope,
      'expectedImpact': action.expectedImpact,
      'graphPathList': ProfitGraphPaths.forPocket(pocket),
      'graphPaths': ProfitGraphPaths.serialize(pocket),
      'groupBy': groupBy,
      'impactKind': action.impactKind,
      'metricTable': ProfitActionPacketBuilder.metricTable(pocket),
      'missingSignalNames': dataGaps.map((gap) => { return gap.signal; }),
      'missingSignals': dataGaps,
      'packetType': `${action.action}Packet`,
      'pocketId': pocket.pocketId,
      'recommendation': action,
      'recommendedBudgetDelta': BudgetActivationManifestBuilder.recommendedBudgetDelta(pocket),
      'risk': action.risk,
      'rowEvidence': ProfitActionPacketBuilder.rowEvidence(pocket),
      'summaryRecommendation': `${ProfitActions.label(action.action)} ${PocketLabel.format(pocket)}; ${ProfitActions.impactLabel(action.impactKind)} ${formatCurrency(action.expectedImpact)} expected impact.`,
      'workflow': workflow,
      'workflowAudit': audit
    };
  }

  static makegoodPacket(
    pocket: Protocol.GeoSegmentMetricsType,
    drilldownConfig: DrillDownConfig.Type,
    drilldownScope: Protocol.DrilldownScopeType | null,
    groupBy: readonly string[],
    dataGaps: readonly DataGap.Type[],
    workflow: ProfitActionWorkflowEntryType | null,
    workflowAudit: readonly ProfitActionWorkflowAuditEntryType[]
  ): Record<string, unknown> {
    const action = ProfitActions.of(pocket);
    const audit = BudgetActivationManifestBuilder.workflowAudit(workflowAudit);
    return {
      'confidence': action.confidence,
      'drilldownConfig': drilldownConfig,
      'drilldownScope': drilldownScope,
      'expectedImpact': action.expectedImpact,
      'graphPathList': ProfitGraphPaths.forPocket(pocket),
      'graphPaths': ProfitGraphPaths.serialize(pocket),
      'groupBy': groupBy,
      'impactKind': action.impactKind,
      'metricTable': ProfitActionPacketBuilder.metricTable(pocket),
      'missingSignalNames': dataGaps.map((gap) => { return gap.signal; }),
      'missingSignals': dataGaps,
      'packetType': 'publisherMakegoodPacket',
      'pocketId': pocket.pocketId,
      'recommendation': action,
      'rowEvidence': ProfitActionPacketBuilder.rowEvidence(pocket),
      'sourceDispute': ProfitActionPacketBuilder.segment(pocket),
      'summaryRecommendation': `Negotiate makegood for ${PocketLabel.format(pocket)}; ${formatCurrency(action.expectedImpact)} expected recoverable impact with ${(action.confidence * 100).toFixed(0)}% confidence.`,
      'workflow': workflow,
      'workflowAudit': audit
    };
  }

  private static rowEvidence(pocket: Protocol.GeoSegmentMetricsType): Record<string, unknown> {
    return {
      'campaignIds': pocket.campaignIds,
      'sampleIris': pocket.sampleIris,
      'sourceRows': pocket.sourceRows
    };
  }

  private static segment(pocket: Protocol.GeoSegmentMetricsType): Record<string, unknown> {
    return {
      'campaignIds': pocket.campaignIds,
      'country': pocket.country,
      'daypart': pocket.daypart,
      'device': pocket.device,
      'offer': pocket.offer,
      'page': pocket.page,
      'source': pocket.source
    };
  }
}
