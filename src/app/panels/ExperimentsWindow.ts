/**
 * ExperimentsWindow — bounded, slice-based pagination for experiment result
 * tables. Holdout Suggestions can return ~3,000 rows; rendering all of them
 * unvirtualized puts ~28k DOM nodes on the page. Rather than a new
 * virtualization dependency, this keeps the DOM bounded to `PAGE_SIZE` visible
 * rows at a time, with the full set always reachable via repeated "show more"
 * — never a silent truncation.
 *
 * Pure and React-free so it's directly unit-testable.
 *
 * @module
 */

export class ExperimentsWindow {
  /** Rows revealed per "show more" step, and the initial visible count. */
  static readonly PAGE_SIZE = 100;

  /** The visible slice of `rows` for the current `visibleCount`. */
  static visibleRows<T>(rows: readonly T[], visibleCount: number): readonly T[] {
    const result = rows.slice(0, visibleCount);
    return result;
  }

  /** The next visible count after one "show more" step, capped at `total`. */
  static nextCount(currentCount: number, total: number): number {
    const result = Math.min(currentCount + ExperimentsWindow.PAGE_SIZE, total);
    return result;
  }
}
