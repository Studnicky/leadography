import type { Anomaly } from '../../alerts/Anomaly.js';
import type { AppStateType, ExperimentHistoryEntryType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { Humanize } from '../vocab/Humanize.js';
import { DrilldownExportRows } from './DrilldownExportRows.js';

export type BottomDrawerExportSpecType = {
  readonly 'columns'?: readonly string[];
  readonly 'filenameBase': string;
  readonly 'rows': readonly Record<string, unknown>[];
};

const DATA_GAP_COLUMNS = ['pocketId', 'signal', 'reason', 'tier', 'source', 'country', 'device'] as const;
const ASK_HIT_COLUMNS = ['id', 'score', 'embeddingText'] as const;

class PocketExportRow {
  static from(pocket: Protocol.GeoSegmentMetricsType): Record<string, unknown> {
    return {
      'country': pocket.country,
      'count': pocket.count,
      'daypart': pocket.daypart,
      'device': pocket.device,
      'geoType': pocket.geoType,
      'h3Cell': pocket.h3Cell,
      'lat': pocket.lat,
      'lng': pocket.lng,
      'offer': pocket.offer,
      'page': pocket.page,
      'pocketId': pocket.pocketId,
      'score': pocket.score,
      'source': pocket.source,
      'tier': pocket.tier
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
  static from(state: AppStateType): readonly Record<string, unknown>[] {
    const rows: Record<string, unknown>[] = [];
    for (const gaps of state.dataGaps.values()) {
      for (const gap of gaps) {
        const pocket = state.pockets.get(gap.pocketId);
        rows.push({
          'country': pocket?.country ?? null,
          'device': pocket?.device ?? null,
          'pocketId': gap.pocketId,
          'reason': gap.reason,
          'signal': gap.signal,
          'source': pocket?.source ?? null,
          'tier': pocket?.tier ?? null
        });
      }
    }
    return rows;
  }
}

class ExperimentExportRows {
  static from(entries: readonly ExperimentHistoryEntryType[]): readonly Record<string, unknown>[] {
    return entries.flatMap((entry) => {
      return entry.rows.map((row) => {
        return {
          ...row,
          'analysis': entry.analysis,
          'runId': entry.id,
          'ranAt': entry.ranAt
        };
      });
    });
  }
}

class InsightExportRows {
  static from(state: AppStateType): BottomDrawerExportSpecType {
    if (state.insightResult?.ready === true) {
      return {
        'columns': state.insightResult.columns,
        'filenameBase': `insight-${Humanize.label(state.insightResult.preset).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(?:^-|-$)/g, '')}`,
        'rows': state.insightResult.rows
      };
    }
    return {
      'columns': ASK_HIT_COLUMNS,
      'filenameBase': 'semantic-search',
      'rows': state.askHits.map((hit) => {
        return {
          'embeddingText': hit.embeddingText ?? null,
          'id': hit.id,
          'score': hit.score
        };
      })
    };
  }
}

export class BottomDrawerExportRows {
  static fromState(state: AppStateType): BottomDrawerExportSpecType {
    switch (state.ui.bottomTab) {
      case 'anomalies':
        return { 'filenameBase': 'anomalies', 'rows': state.anomalies.map(AnomalyExportRow.from) };
      case 'data-gaps':
        return { 'columns': DATA_GAP_COLUMNS, 'filenameBase': 'data-gaps', 'rows': DataGapExportRows.from(state) };
      case 'drilldown':
        return { 'filenameBase': 'drilldown', 'rows': DrilldownExportRows.fromTree(state.drilldownTree) };
      case 'experiments':
        return { 'filenameBase': 'experiments', 'rows': ExperimentExportRows.from(state.experimentHistory) };
      case 'insights':
        return InsightExportRows.from(state);
      case 'pockets':
        return { 'filenameBase': 'pockets', 'rows': Array.from(state.pockets.values()).map(PocketExportRow.from) };
      case 'rejects':
        return { 'filenameBase': 'rejects', 'rows': state.rejects.map(RejectExportRow.from) };
      case 'tuning':
        return { 'filenameBase': 'tuning', 'rows': [] };
    }
  }
}
