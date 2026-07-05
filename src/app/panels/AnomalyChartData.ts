/**
 * AnomalyChartData — shapes drilldown-filtered anomalies into stacked severity
 * counts by metric for the panel chart.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';

type SeverityCountType = Record<Anomaly.Type['severity'], number>;

export class AnomalyChartData {
  static metricSeverityCountsFrom(anomalies: readonly Anomaly.Type[]): { 'critical': number; 'high': number; 'label': string; 'medium': number; 'metric': Anomaly.Type['metric']; 'total': number }[] {
    const counts = new Map<Anomaly.Type['metric'], SeverityCountType>();
    for (const anomaly of anomalies) {
      const current = counts.get(anomaly.metric) ?? { 'critical': 0, 'high': 0, 'medium': 0 };
      current[anomaly.severity] += 1;
      counts.set(anomaly.metric, current);
    }
    const result = [...counts.entries()]
      .map(([metric, count]) => {
        const total = count.critical + count.high + count.medium;
        return { ...count, 'label': metric, 'metric': metric, 'total': total };
      })
      .sort((a, b) => {
        const countDelta = b.total - a.total;
        if (countDelta !== 0) { return countDelta; }
        return a.metric.localeCompare(b.metric);
      });
    return result;
  }
}
