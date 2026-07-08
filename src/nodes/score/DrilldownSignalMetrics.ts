/**
 * Derive per-group seven-signal drilldown metrics from retained records.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { DataRecordType } from '../../drilldown/types/index.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

import { Metrics } from '../../scoring/Metrics.js';
import { EvaluateBucket } from './EvaluateBucket.js';
import { ScoreRecordDeltas } from './ScoreRecordDeltas.js';

export class DrilldownSignalMetrics {
  static fromRecords(
    records: readonly DataRecordType[],
    config: ConfigEntity.Type
  ): {
    'confidence': number | null;
    'sampleSize': number;
    'signals': GeoSegmentMetrics.SignalsBreakdownType | null;
    'tier': GeoSegmentMetrics.MetricsType['tier'];
    'trafficQuality': number | null;
  } {
    const counters: GeoSegmentMetrics.CountersType = {
      'approvalLatencyCount': 0,
      'approvalLatencyMsSum': 0,
      'approvedCount': 0,
      'clickCount': 0,
      'complaintCount': 0,
      'duplicateCount': 0,
      'leadCount': 0,
      'payout': 0,
      'postbackCount': 0,
      'refundValue': 0,
      'rejectedCount': 0,
      'reportedConversions': 0,
      'revenue': 0,
      'saleValue': 0,
      'spend': 0,
      'totalCount': 0,
      'unsubscribeCount': 0,
      'validContactCount': 0
    };
    const clickSeries: number[] = [];
    const cplSeries: number[] = [];
    const seriesCap = config.sourceEval.baselineMax;

    for (const record of records) {
      const rawRecordType = record['recordType'];
      if (typeof rawRecordType !== 'string') {
        counters.totalCount += 1;
        clickSeries.push(0);
        if (clickSeries.length > seriesCap) {
          clickSeries.shift();
        }
      } else {
        const delta = ScoreRecordDeltas.fromCanonicalRecord(record, rawRecordType);
        counters.approvalLatencyCount += delta.approvalLatencyCountDelta;
        counters.approvalLatencyMsSum += delta.approvalLatencyMsDelta;
        counters.approvedCount += delta.approvedDelta;
        counters.clickCount += delta.clickDelta;
        counters.complaintCount += delta.complaintDelta;
        counters.duplicateCount += delta.duplicateDelta;
        counters.leadCount += delta.leadDelta;
        counters.payout += delta.payoutDelta;
        counters.postbackCount += delta.postbackDelta;
        counters.refundValue += delta.refundValueDelta;
        counters.rejectedCount += delta.rejectedDelta;
        counters.reportedConversions += delta.reportedConversionsDelta;
        counters.revenue += delta.revenueDelta;
        counters.saleValue += delta.saleValueDelta;
        counters.spend += delta.spendDelta;
        counters.totalCount += delta.totalDelta;
        counters.unsubscribeCount += delta.unsubscribeDelta;
        counters.validContactCount += delta.validContactDelta;

        clickSeries.push(delta.clickDelta);
        if (clickSeries.length > seriesCap) {
          clickSeries.shift();
        }
      }

      const currentCpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': counters.spend });
      if (currentCpl !== null) {
        cplSeries.push(currentCpl);
        if (cplSeries.length > seriesCap) {
          cplSeries.shift();
        }
      }
    }

    const metrics = EvaluateBucket.evaluate({
      'clickSeries': clickSeries,
      'counters': counters,
      'cplSeries': cplSeries,
      'signals': config.signals,
      'sourceEval': config.sourceEval,
      'tierThresholds': config.tierThresholds
    });

    return {
      'confidence': metrics.confidence,
      'sampleSize': counters.totalCount,
      'signals': metrics.signals,
      'tier': metrics.tier,
      'trafficQuality': metrics.trafficQuality
    };
  }
}
