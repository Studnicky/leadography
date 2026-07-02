/**
 * ReadoutTab — the seven "readout" bottom-tab values and their display order.
 * Deliberately excludes `'experiments'`, which F-S-2 promotes to its own
 * elevated action surface outside this tab group rather than a same-weight
 * 8th readout. Extracted from `BottomTabBar.tsx` so the value set/ordering
 * contract and the tab-value type guard are directly unit-testable without
 * mounting the component.
 *
 * `'tuning'` is analytics (re-scores already-ingested data), not data-in —
 * it belongs in this readout group, ordered last since it's a settings
 * surface rather than a result surface.
 *
 * @module
 */

type ReadoutTabValueType = 'anomalies' | 'data-gaps' | 'drilldown' | 'insights' | 'pockets' | 'rejects' | 'tuning';

export class ReadoutTab {
  static readonly ORDERED: readonly { 'label': string; 'value': ReadoutTabValueType }[] = [
    { 'label': 'Pockets', 'value': 'pockets' },
    { 'label': 'Insights', 'value': 'insights' },
    { 'label': 'Drilldown', 'value': 'drilldown' },
    { 'label': 'Rejects', 'value': 'rejects' },
    { 'label': 'Data Gaps', 'value': 'data-gaps' },
    { 'label': 'Anomalies', 'value': 'anomalies' },
    { 'label': 'Tuning', 'value': 'tuning' }
  ];

  /** True for any bottomTab value belonging to this tab group (excludes 'experiments'). */
  static isValue(value: string): value is ReadoutTabValueType {
    const result = ReadoutTab.ORDERED.some((tab) => { const match = tab.value === value; return match; });
    return result;
  }
}
