/**
 * RejectChartData — shapes drilldown-filtered rejected rows into reason-count
 * bars for the Rejects panel chart.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

function reasonCategory(reason: string): string {
  const colonIdx = reason.indexOf(':');
  if (colonIdx > 0 && colonIdx < 60) {
    return reason.slice(0, colonIdx).trim();
  }
  if (reason.length > 60) {
    return `${reason.slice(0, 57).trimEnd()}...`;
  }
  return reason;
}

export class RejectChartData {
  static reasonCountsFrom(rows: readonly Protocol.RejectedRowType[]): { 'count': number; 'label': string }[] {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const label = reasonCategory(row.reason);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const result = [...counts.entries()]
      .map(([label, count]) => { return { 'count': count, 'label': label }; })
      .sort((a, b) => {
        const countDelta = b.count - a.count;
        if (countDelta !== 0) { return countDelta; }
        return a.label.localeCompare(b.label);
      });
    return result;
  }
}
