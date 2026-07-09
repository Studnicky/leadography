import type { Anomaly } from '../../alerts/Anomaly.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { AppStateType, ExperimentHistoryEntryType, ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { ReasonCategory } from '../lib/ReasonCategory.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { DataRequestPacketBuilder } from '../ops/DataRequestPacketBuilder.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { ProfitGraphPaths } from '../ops/ProfitGraphPaths.js';
import { ServerJobManifestBuilder } from '../ops/ServerJobManifestBuilder.js';
import { Humanize } from '../vocab/Humanize.js';
import { DrilldownExportRows } from './DrilldownExportRows.js';

export type BottomDrawerExportSpecType = {
  'columns'?: string[];
  'filenameBase': string;
  'rows': Record<string, unknown>[];
};

type BottomDrawerExportContextType = {
  readonly 'windowedCellIds': ReadonlySet<string> | null;
};

type PocketExportContextType = {
  readonly 'drilldownScope'?: Protocol.DrilldownScopeType | null;
  readonly 'groupBy'?: readonly string[];
  readonly 'workflow'?: ProfitActionWorkflowEntryType | null;
  readonly 'workflowAudit'?: readonly ProfitActionWorkflowAuditEntryType[];
};

type DataGapExportRowType = {
  readonly 'gap': DataGap.Type;
  readonly 'pocket': Protocol.GeoSegmentMetricsType | undefined;
};

const DATA_GAP_COLUMNS = ['pocketId', 'signal', 'reason', 'decisionUnlocked', 'expectedValue', 'spendAtRisk', 'tier', 'source', 'country', 'device', 'dataRequestPacket'] as const;
const ASK_HIT_COLUMNS = ['id', 'score', 'embeddingText'] as const;
const POCKET_FIELD_MAP = {
  'country': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.country;
    return result; },
  'device': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.device;
    return result; },
  'geo': (pocket: Protocol.GeoSegmentMetricsType) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'source': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.source;
    return result; },
  'tier': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.tier;
    return result; }
};

const DATA_GAP_FIELD_MAP = {
  'country': (row: DataGapExportRowType) => { return row.pocket?.country ?? null; },
  'device': (row: DataGapExportRowType) => { return row.pocket?.device ?? null; },
  'geo': (row: DataGapExportRowType) => { return row.pocket === undefined ? null : GeoFilter.resolutionOf(row.pocket); },
  'source': (row: DataGapExportRowType) => { return row.pocket?.source ?? null; },
  'tier': (row: DataGapExportRowType) => { return row.pocket?.tier ?? null; }
};

const DATA_GAP_PROJECTION_ACCESSORS = {
  ...DATA_GAP_FIELD_MAP,
  'reason': (row: DataGapExportRowType) => { const result = row.gap.reason;
    return result; },
  'signal': (row: DataGapExportRowType) => { const result = row.gap.signal;
    return result; }
};

function rawStringField(raw: Record<string, unknown>, key: string): string | null {
  const value = raw[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function isLeadTier(value: string): value is Protocol.LeadTierType {
  return value === 'poison' || value === 'scale' || value === 'uncertain' || value === 'watchlist';
}

function windowedRows<T>(
  rows: readonly T[],
  context: BottomDrawerExportContextType,
  pocketOf: (row: T) => Protocol.GeoSegmentMetricsType | undefined
): T[] {
  if (context.windowedCellIds === null) {
    return [...rows];
  }
  const windowedCellIds = context.windowedCellIds;
  const result = rows.filter((row) => {
    const pocket = pocketOf(row);
    return pocket !== undefined && windowedCellIds.has(pocket.geohashCell);
  });
  return result;
}

function pocketFromId(state: AppStateType, pocketId: string | null | undefined): Protocol.GeoSegmentMetricsType | undefined {
  if (pocketId === null || pocketId === undefined || pocketId === '') { return undefined; }
  const result = state.pockets.get(pocketId);
  return result;
}

function pocketIdOfInsight(row: Protocol.InsightRowType): string | null {
  const value = row['pocketId'];
  return typeof value === 'string' && value !== '' ? value : null;
}

function pocketIdOfSemanticHit(hit: Protocol.SemanticHitType): string | null {
  const result = hit.pocketId ?? null;
  return result;
}

function insightFieldMap(columns: readonly string[]): SharedDataFilterFieldMapType<Protocol.InsightRowType> {
  const columnSet = new Set(columns);
  const map: SharedDataFilterFieldMapType<Protocol.InsightRowType> = {};
  if (columnSet.has('tier')) {
    map.tier = (row) => {
      const value = row['tier'];
      return typeof value === 'string' && isLeadTier(value) ? value : null;
    };
  }
  if (columnSet.has('country')) {
    map.country = (row) => {
      const value = row['country'];
      return typeof value === 'string' ? value : null;
    };
  }
  if (columnSet.has('device')) {
    map.device = (row) => {
      const value = row['device'];
      return typeof value === 'string' ? value : null;
    };
  }
  if (columnSet.has('source')) {
    map.source = (row) => {
      const value = row['source'];
      return typeof value === 'string' ? value : null;
    };
  }
  if (!columnSet.has('source') && columnSet.has('platform')) {
    map.source = (row) => {
      const value = row['platform'];
      return typeof value === 'string' ? value : null;
    };
  }
  return map;
}

function scopedPockets(state: AppStateType, context: BottomDrawerExportContextType): Protocol.GeoSegmentMetricsType[] {
  const scoped = DrilldownScope.apply([...state.pockets.values()], state.drilldownScope, POCKET_FIELD_MAP, (pocket) => {
    const result = pocket.pocketId;
    return result;
  });
  const result = windowedRows(scoped, context, (pocket) => { const result = pocket;
    return result; });
  return result;
}

function scopedAnomalies(state: AppStateType, context: BottomDrawerExportContextType): Anomaly.Type[] {
  const fieldMap = {
    'country': (anomaly: Anomaly.Type) => { return state.pockets.get(anomaly.pocketId)?.country ?? null; },
    'device': (anomaly: Anomaly.Type) => { return state.pockets.get(anomaly.pocketId)?.device ?? null; },
    'geo': (anomaly: Anomaly.Type) => {
      const pocket = state.pockets.get(anomaly.pocketId);
      return pocket === undefined ? null : GeoFilter.resolutionOf(pocket);
    },
    'source': (anomaly: Anomaly.Type) => { return state.pockets.get(anomaly.pocketId)?.source ?? null; },
    'tier': (anomaly: Anomaly.Type) => { return state.pockets.get(anomaly.pocketId)?.tier ?? null; }
  };
  const filtered = DrilldownScope.apply(state.anomalies, state.drilldownScope, fieldMap, (anomaly) => {
    const result = anomaly.pocketId;
    return result;
  });
  const projected = ProjectionDrilldown.applyProjection(filtered, state.drilldownScope, 'anomalies', {
    'metric': (anomaly) => { const result = anomaly.metric;
      return result; },
    'severity': (anomaly) => { const result = anomaly.severity;
      return result; }
  });
  const result = windowedRows(projected, context, (anomaly) => { const result = pocketFromId(state, anomaly.pocketId);
    return result; });
  return result;
}

function projectionValueOf(row: Protocol.ExperimentRowType, key: string): string | null {
  const value = row[key];
  if (typeof value === 'string') { return value; }
  if (typeof value === 'number') { return String(value); }
  return null;
}

function experimentPocketIdOf(row: Protocol.ExperimentRowType): string | null {
  const value = row['pocketId'];
  return typeof value === 'string' && value !== '' ? value : null;
}

function experimentFieldMap(pockets: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>) {
  return {
    'country': (row: Protocol.ExperimentRowType) => {
      const pocketId = experimentPocketIdOf(row);
      return pocketId === null ? null : pockets.get(pocketId)?.country ?? null;
    },
    'device': (row: Protocol.ExperimentRowType) => {
      const pocketId = experimentPocketIdOf(row);
      return pocketId === null ? null : pockets.get(pocketId)?.device ?? null;
    },
    'geo': (row: Protocol.ExperimentRowType) => {
      const pocketId = experimentPocketIdOf(row);
      const pocket = pocketId === null ? undefined : pockets.get(pocketId);
      return pocket === undefined ? null : GeoFilter.resolutionOf(pocket);
    },
    'source': (row: Protocol.ExperimentRowType) => {
      const pocketId = experimentPocketIdOf(row);
      return pocketId === null ? null : pockets.get(pocketId)?.source ?? null;
    },
    'tier': (row: Protocol.ExperimentRowType) => {
      const pocketId = experimentPocketIdOf(row);
      return pocketId === null ? null : pockets.get(pocketId)?.tier ?? null;
    }
  };
}

function experimentProjectionAccessors(analysis: Protocol.ExperimentAnalysisType): Record<string, (row: Protocol.ExperimentRowType) => string | null> {
  return {
    'analysis': () => { const result = analysis;
      return result; },
    'currentTier': (row) => { const result = projectionValueOf(row, 'currentTier');
      return result; },
    'dimensionField': (row) => { const result = projectionValueOf(row, 'dimensionField');
      return result; },
    'dimensionValue': (row) => { const result = projectionValueOf(row, 'dimensionValue');
      return result; },
    'holdoutDimension': (row) => { const result = projectionValueOf(row, 'holdoutDimension');
      return result; },
    'landingPageUrl': (row) => { const result = projectionValueOf(row, 'landingPageUrl');
      return result; },
    'pocketId': (row) => { const result = projectionValueOf(row, 'pocketId');
      return result; },
    'powerReadiness': (row) => { const result = projectionValueOf(row, 'powerReadiness');
      return result; },
    'shiftDirection': (row) => { const result = projectionValueOf(row, 'shiftDirection');
      return result; },
    'signal': (row) => { const result = projectionValueOf(row, 'signal');
      return result; },
    'suggestionCategory': (row) => { const result = projectionValueOf(row, 'suggestionCategory');
      return result; }
  };
}

function scopedRejects(state: AppStateType, context: BottomDrawerExportContextType): Protocol.RejectedRowType[] {
  const rejectFieldMap = {
    'country': (row: Protocol.RejectedRowType) => { const result = rawStringField(row.raw, 'country');
      return result; },
    'device': (row: Protocol.RejectedRowType) => { const result = rawStringField(row.raw, 'device');
      return result; },
    'source': (row: Protocol.RejectedRowType) => { const result = rawStringField(row.raw, 'source');
      return result; }
  };
  const filtered = DrilldownScope.apply(state.rejects, state.drilldownScope, rejectFieldMap, (row) => {
    const result = rawStringField(row.raw, 'pocketId');
    return result;
  });
  const projected = ProjectionDrilldown.applyProjection(filtered, state.drilldownScope, 'rejects', {
    'reason': (row) => { return ReasonCategory.of(row.reason); }
  });
  const result = windowedRows(projected, context, (row) => { const result = pocketFromId(state, rawStringField(row.raw, 'pocketId'));
    return result; });
  return result;
}

class PocketExportRow {
  private static discoverySummary(peers: readonly Protocol.ProfitDiscoveryPeerType[] | undefined): null | string {
    if (peers === undefined || peers.length === 0) { return null; }
    const result = peers.map((peer) => {
      const result = `${peer.pocketId}:${peer.score.toFixed(3)}:${peer.graphPath}`;
      return result;
    }).join('|');
    return result;
  }

  private static evidencePacket(pocket: Protocol.GeoSegmentMetricsType, context: PocketExportContextType): string {
    const action = ProfitActions.of(pocket);
    const result = JSON.stringify({
      'campaignIds': pocket.campaignIds,
      'drilldownScope': context.drilldownScope ?? null,
      'graphPaths': ProfitGraphPaths.forPocket(pocket),
      'groupBy': context.groupBy ?? [],
      'metrics': pocket.profitMetrics ?? null,
      'pocketId': pocket.pocketId,
      'recommendation': action,
      'sampleIris': pocket.sampleIris,
      'similarityAndGraphDiscovery': pocket.profitDiscovery ?? null,
      'sourceRows': pocket.sourceRows,
      'tier': pocket.tier,
      'workflow': context.workflow ?? null,
      'workflowAudit': context.workflowAudit ?? []
    });
    return result;
  }

  static from(pocket: Protocol.GeoSegmentMetricsType, context: PocketExportContextType = {}): Record<string, unknown> {
    const action = ProfitActions.of(pocket);
    return {
      'campaignIds': pocket.campaignIds.join('|') || null,
      'count': pocket.count,
      'country': pocket.country,
      'daypart': pocket.daypart,
      'device': pocket.device,
      'drilldownScope': context.drilldownScope === undefined ? null : JSON.stringify(context.drilldownScope),
      'evidencePacket': PocketExportRow.evidencePacket(pocket, context),
      'geohashCell': pocket.geohashCell,
      'geoType': pocket.geoType,
      'groupBy': context.groupBy === undefined ? null : context.groupBy.join('|'),
      'lat': pocket.lat,
      'lng': pocket.lng,
      'offer': pocket.offer,
      'page': pocket.page,
      'pocketId': pocket.pocketId,
      'profitAction': action.action,
      'profitApprovedLeadRate': pocket.profitMetrics?.approvedLeadRate ?? null,
      'profitComplaintRate': pocket.profitMetrics?.complaintRate ?? null,
      'profitConfidence': action.confidence,
      'profitContaminationRadius': PocketExportRow.discoverySummary(pocket.profitDiscovery?.contaminationRadius),
      'profitCpl': pocket.profitMetrics?.cpl ?? null,
      'profitDuplicateRate': pocket.profitMetrics?.duplicateRate ?? null,
      'profitExpectedImpact': action.expectedImpact,
      'profitGraphPaths': ProfitGraphPaths.serialize(pocket),
      'profitImpactKind': action.impactKind,
      'profitMargin': pocket.profitMetrics?.margin ?? null,
      'profitPayout': pocket.profitMetrics?.payout ?? null,
      'profitPoisonLookalikes': PocketExportRow.discoverySummary(pocket.profitDiscovery?.poisonLookalikes),
      'profitReason': action.reason,
      'profitRejectionRate': pocket.profitMetrics?.rejectionRate ?? null,
      'profitRevenue': pocket.profitMetrics?.revenue ?? null,
      'profitRevenuePerLead': pocket.profitMetrics?.revenuePerLead ?? null,
      'profitRisk': action.risk,
      'profitScaleLookalikes': PocketExportRow.discoverySummary(pocket.profitDiscovery?.scaleLookalikes),
      'profitSpend': pocket.profitMetrics?.spend ?? null,
      'profitSuppressionRate': pocket.profitMetrics?.suppressionRate ?? null,
      'profitTruthGapRate': pocket.profitMetrics?.truthGapRate ?? null,
      'sampleIris': pocket.sampleIris.join('|'),
      'score': pocket.score,
      'source': pocket.source,
      'sourceRows': pocket.sourceRows.map((row) => { const result = `${row.sourceFileId}:${row.sourceRowNumber.toString()}`;
        return result; }).join('|') || null,
      'tier': pocket.tier,
      'workflowNote': context.workflow?.note ?? null,
      'workflowOwner': context.workflow?.owner ?? null,
      'workflowStatus': context.workflow?.status ?? null,
      'workflowUpdatedAt': context.workflow?.updatedAt ?? null
    };
  }
}

class RejectExportRow {
  static from(row: Protocol.RejectedRowType): Record<string, unknown> {
    return {
      ...row.raw,
      'reason': row.reason,
      'rowIndex': row.rowIndex,
      'uploadId': row.uploadId
    };
  }
}

class AnomalyExportRow {
  static from(anomaly: Anomaly.Type): Record<string, unknown> {
    return {
      'category': anomaly.category,
      'metric': anomaly.metric,
      'observedValue': anomaly.observedValue,
      'pocketId': anomaly.pocketId,
      'populationMean': anomaly.populationMean,
      'populationStdDev': anomaly.populationStdDev,
      'reason': anomaly.reason,
      'severity': anomaly.severity,
      'zScore': anomaly.zScore
    };
  }
}

class DataGapExportRows {
  private static dataRequestPacket(gap: DataGap.Type, pocket: Protocol.GeoSegmentMetricsType | undefined, state: AppStateType): string {
    const result = DataRequestPacketBuilder.serialize(gap, pocket, state.drilldownConfig, state.drilldownScope, state.groupBy);
    return result;
  }

  static from(state: AppStateType, context: BottomDrawerExportContextType): readonly Record<string, unknown>[] {
    const gapRows: DataGapExportRowType[] = [];
    for (const gaps of state.dataGaps.values()) {
      for (const gap of gaps) {
        const pocket = state.pockets.get(gap.pocketId);
        gapRows.push({ 'gap': gap, 'pocket': pocket });
      }
    }
    const scoped = DrilldownScope.apply(gapRows, state.drilldownScope, DATA_GAP_FIELD_MAP, (row) => {
      const result = row.gap.pocketId;
      return result;
    });
    const projected = ProjectionDrilldown.applyProjection(scoped, state.drilldownScope, 'data-gaps', DATA_GAP_PROJECTION_ACCESSORS);
    const filtered = windowedRows(projected, context, (row) => { const result = row.pocket;
      return result; });
    const rows = filtered.map((row) => {
      const gap = row.gap;
      const pocket = row.pocket;
      return {
        'country': pocket?.country ?? null,
        'dataRequestPacket': DataGapExportRows.dataRequestPacket(gap, pocket, state),
        'decisionUnlocked': gap.decisionUnlocked ?? null,
        'device': pocket?.device ?? null,
        'expectedValue': gap.expectedValue ?? null,
        'pocketId': gap.pocketId,
        'reason': gap.reason,
        'signal': gap.signal,
        'source': pocket?.source ?? null,
        'spendAtRisk': gap.spendAtRisk ?? null,
        'tier': pocket?.tier ?? null
      };
    });
    return rows;
  }
}

class ExperimentExportRows {
  static from(entries: readonly ExperimentHistoryEntryType[], state: AppStateType, context: BottomDrawerExportContextType): readonly Record<string, unknown>[] {
    const result = entries.flatMap((entry) => {
      const fieldMap = experimentFieldMap(state.pockets);
      const scoped = DrilldownScope.apply(entry.rows, state.drilldownScope, fieldMap, experimentPocketIdOf);
      const projected = ProjectionDrilldown.applyProjection(scoped, state.drilldownScope, 'experiments', experimentProjectionAccessors(entry.analysis));
      const filtered = windowedRows(projected, context, (row) => { const result = pocketFromId(state, experimentPocketIdOf(row));
        return result; });
      return filtered.map((row) => {
        return {
          ...row,
          'analysis': entry.analysis,
          'ranAt': entry.ranAt,
          'runId': entry.id
        };
      });
    });
    return result;
  }
}

class InsightExportRows {
  static from(state: AppStateType, context: BottomDrawerExportContextType): BottomDrawerExportSpecType {
    if (state.insightResult?.ready === true) {
      const scoped = DrilldownScope.apply(
        state.insightResult.rows,
        state.drilldownScope,
        insightFieldMap(state.insightResult.columns),
        pocketIdOfInsight
      );
      const rows = windowedRows(scoped, context, (row) => { const result = pocketFromId(state, pocketIdOfInsight(row));
        return result; });
      return {
        'columns': state.insightResult.columns,
        'filenameBase': `insight-${Humanize.label(state.insightResult.preset).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(?:^-|-$)/g, '')}`,
        'rows': rows
      };
    }
    const scopedHits = ProjectionDrilldown.applyProjection(
      state.askHits,
      state.drilldownScope,
      'insights',
      {
        'pocketId': (hit) => { return hit.pocketId ?? null; },
        'semanticHitId': (hit) => { const result = hit.id;
          return result; }
      }
    );
    const hits = windowedRows(scopedHits, context, (hit) => { const result = pocketFromId(state, pocketIdOfSemanticHit(hit));
      return result; });
    return {
      'columns': [...ASK_HIT_COLUMNS],
      'filenameBase': 'semantic-search',
      'rows': hits.map((hit) => {
        return {
          'embeddingText': hit.embeddingText ?? null,
          'id': hit.id,
          'score': hit.score
        };
      })
    };
  }
}

class TuningExportRows {
  static from(state: AppStateType, context: BottomDrawerExportContextType): readonly Record<string, unknown>[] {
    const scopedPockets = DrilldownScope.apply([...state.pockets.values()], state.drilldownScope, POCKET_FIELD_MAP, (pocket) => {
      const result = pocket.pocketId;
      return result;
    });
    const windowedPockets = windowedRows(scopedPockets, context, (pocket) => { const result = pocket;
      return result; });
    const serverJobManifest = ServerJobManifestBuilder.request(state, windowedPockets);
    return [{
      'budgetActivationLastRunAt': state.budgetActivationRuns[0]?.executedAt ?? null,
      'budgetActivationRunCount': state.budgetActivationRuns.length,
      'connectorEnabled': state.connectorRefresh.enabled,
      'connectorIntervalMs': state.connectorRefresh.intervalMs,
      'connectorLastMessage': state.connectorRefresh.lastMessage,
      'connectorLastRunAt': state.connectorRefresh.lastRunAt,
      'connectorNextRunAt': state.connectorRefresh.nextRunAt,
      'connectorRunCount': state.connectorRefresh.runCount,
      'connectorSource': state.connectorRefresh.source,
      'connectorStatus': state.connectorRefresh.status,
      'profitAlertedActionCount': state.profitAlertedActionKeys.size,
      'profitAlertedActionKeys': [...state.profitAlertedActionKeys].join('|'),
      'queuedBudgetActivationCount': state.budgetActivationQueue.length,
      'rowCap': state.cap,
      'serverJobManifest': ServerJobManifestBuilder.serialize(serverJobManifest),
      'serverJobManifestVersion': 'leadography.server-job-manifest.v2',
      'thresholdPoison': state.thresholds.poisonFloor,
      'thresholdScale': state.thresholds.scaleFloor,
      'thresholdWatchlist': state.thresholds.watchFloor
    }];
  }
}

export class BottomDrawerExportRows {
  static fromPocket(pocket: Protocol.GeoSegmentMetricsType, context: PocketExportContextType = {}): Record<string, unknown> {
    const result = PocketExportRow.from(pocket, context);
    return result;
  }

  static fromState(
    state: AppStateType,
    context: BottomDrawerExportContextType = { 'windowedCellIds': null }
  ): BottomDrawerExportSpecType {
    switch (state.ui.bottomTab) {
      case 'anomalies':
        return { 'filenameBase': 'anomalies', 'rows': scopedAnomalies(state, context).map(AnomalyExportRow.from) };
      case 'data-gaps':
        return { 'columns': [...DATA_GAP_COLUMNS], 'filenameBase': 'data-gaps', 'rows': [...DataGapExportRows.from(state, context)] };
      case 'drilldown':
        return { 'filenameBase': 'drilldown', 'rows': [...DrilldownExportRows.fromTree(state.drilldownTree)] };
      case 'enrichments': {
        const insights = InsightExportRows.from(state, context);
        const experiments = ExperimentExportRows.from(state.experimentHistory, state, context);
        return {
          'filenameBase': 'enrichments',
          'rows': [
            ...insights.rows.map((row) => { return { ...row, 'enrichmentType': 'insight' }; }),
            ...experiments.map((row) => { return { ...row, 'enrichmentType': 'experiment' }; })
          ]
        };
      }
      case 'pockets':
        return {
          'filenameBase': 'pockets',
          'rows': scopedPockets(state, context).map((pocket) => {
            const workflowAudit = state.profitActionWorkflowAudit.filter((entry) => { return entry.pocketId === pocket.pocketId; });
            return BottomDrawerExportRows.fromPocket(pocket, {
              'drilldownScope': state.drilldownScope,
              'groupBy': state.groupBy,
              'workflow': state.profitActionWorkflow.get(pocket.pocketId) ?? null,
              'workflowAudit': workflowAudit
            });
          })
        };
      case 'rejects':
        return { 'filenameBase': 'rejects', 'rows': scopedRejects(state, context).map(RejectExportRow.from) };
      case 'tuning':
        return { 'filenameBase': 'tuning', 'rows': [...TuningExportRows.from(state, context)] };
    }
  }
}
