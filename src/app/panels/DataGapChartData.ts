/**
 * DataGapChartData — shapes drilldown-filtered data-gap rows into categorical
 * counts for the panel chart.
 *
 * @module
 */

import type { DataGap } from '../../schemas/analysis/DataGap.js';

export class DataGapChartData {
  static signalCountsFrom(gaps: readonly DataGap.Type[]): { 'count': number; 'label': string; 'signal': DataGap.SignalType }[] {
    const counts = new Map<DataGap.SignalType, number>();
    for (const gap of gaps) {
      counts.set(gap.signal, (counts.get(gap.signal) ?? 0) + 1);
    }
    const result = [...counts.entries()]
      .map(([signal, count]) => { return { 'count': count, 'label': signal, 'signal': signal }; })
      .sort((a, b) => {
        const countDelta = b.count - a.count;
        if (countDelta !== 0) { return countDelta; }
        return a.signal.localeCompare(b.signal);
      });
    return result;
  }
}
