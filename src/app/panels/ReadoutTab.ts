/**
 * ReadoutTab — the bottom-tab values and their display order. Extracted
 * from `BottomTabBar.tsx` so the value set/ordering contract and the
 * tab-value type guard are directly unit-testable without mounting the
 * component.
 *
 * `'tuning'` is analytics (re-scores already-ingested data), not data-in —
 * it's ordered last since it's a settings surface rather than a result
 * surface. `'experiments'` is the app's one action-producing tab (run a test
 * → get a recommendation); it's ordered second-to-last, ahead of Tuning.
 *
 * @module
 */

type ReadoutTabValueType = 'anomalies' | 'data-gaps' | 'drilldown' | 'experiments' | 'insights' | 'pockets' | 'rejects' | 'tuning';

export class ReadoutTab {
  static readonly ORDERED: readonly { 'label': string; 'value': ReadoutTabValueType }[] = [
    { 'label': 'Pockets', 'value': 'pockets' },
    { 'label': 'Drilldown', 'value': 'drilldown' },
    { 'label': 'Insights', 'value': 'insights' },
    { 'label': 'Rejects', 'value': 'rejects' },
    { 'label': 'Data Gaps', 'value': 'data-gaps' },
    { 'label': 'Anomalies', 'value': 'anomalies' },
    { 'label': 'Experiments', 'value': 'experiments' },
    { 'label': 'Tuning', 'value': 'tuning' }
  ];

  /** True for any bottomTab value belonging to this tab group. */
  static isValue(value: string): value is ReadoutTabValueType {
    const result = ReadoutTab.ORDERED.some((tab) => { const match = tab.value === value; return match; });
    return result;
  }
}
