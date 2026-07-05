/**
 * DrilldownMetrics — pure per-node metric derivation for the Drilldown
 * execution panel. Extracted from DrilldownPanel.tsx so the formulas are
 * directly unit-testable without mounting React.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { Pluralize } from '../lib/Pluralize.js';

export class DrilldownMetrics {
  /** Cost-per-lead: spend / leadCount. Returns null when not computable. */
  static cpl(counters: Protocol.DrilldownCountersType): null | number {
    if (counters.leadCount <= 0) { return null; }
    return counters.spend / counters.leadCount;
  }

  /** Approved-lead rate: approvedCount / leadCount as a fraction 0–1. */
  static approvedRate(counters: Protocol.DrilldownCountersType): null | number {
    if (counters.leadCount <= 0) { return null; }
    return counters.approvedCount / counters.leadCount;
  }

  /** Margin: (revenue − spend) / revenue as a fraction. Null when revenue is not computable. */
  static margin(counters: Protocol.DrilldownCountersType): null | number {
    if (counters.revenue <= 0) { return null; }
    return (counters.revenue - counters.spend) / counters.revenue;
  }

  /** Format a dollar amount compactly. */
  static formatCurrency(value: number): string {
    const result = value.toLocaleString('en-US', { 'currency': 'USD', 'maximumFractionDigits': 2, 'minimumFractionDigits': 2, 'style': 'currency' });
    return result;
  }

  /** Format a fraction (0–1) as a percentage string. */
  static formatRate(fraction: number): string {
    const result = `${(fraction * 100).toFixed(1)}%`;
    return result;
  }

  /**
   * F-U-11: true when the session's retention cap evicted some of a
   * pocket's records before they were ever reified, so the drilldown tree
   * only reflects a subset of the pocket's full record count. `retained`
   * is null before any drilldown result has landed.
   */
  static isPartiallyRetained(retained: null | number, total: number): boolean {
    return retained !== null && retained < total;
  }

  /**
   * Honest copy for a partially- or fully-evicted drilldown pocket. Shared
   * by the panel's render and its regression tests so the two can never
   * drift apart.
   */
  static retentionCapBannerText(retained: number, total: number): string {
    return `Showing ${retained.toLocaleString()} of ${total.toLocaleString()} ${Pluralize.word(total, 'record')} — records beyond the ` +
      'retention cap aren\'t kept for drill-down. Raise the cap under Tuning → Performance to retain more.';
  }
}
