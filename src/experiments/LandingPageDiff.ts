/**
 * LandingPageDiff — computes per-landing-page performance shifts between two
 * snapshot windows.
 *
 * Diffs a before and after array of PageSnapshotType entries keyed by
 * landingPageUrl (null URLs treated as a single "__null__" bucket). For each
 * page present in either snapshot, a LandingPageShift record is produced that
 * captures the direction of change, signed delta, and magnitude. Pages only in
 * the after snapshot are classified as "new"; pages only in the before snapshot
 * are classified as "dropped". Output is sorted by magnitude descending, with
 * shiftDirection as an alphabetical tiebreak.
 *
 * @module
 */

import type { LandingPageShift } from '../schemas/analysis/LandingPageShift.js';

// ── Constants ──────────────────────────────────────────────────────────────────

const NULL_URL_KEY = '__null__';
const SHIFT_THRESHOLD = 0.005;

// ── Internal types ────────────────────────────────────────────────────────────

type ShiftDirection = LandingPageShift.Type['shiftDirection'];

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace LandingPageDiff {

  /** A single-period snapshot of a landing page's performance. */
  export type PageSnapshotType = {
    'approvedLeadRate': number | null;
    'landingPageUrl': string | null;
    'sampleSize': number;
  };

  /**
   * Diff two landing-page snapshot arrays and return a shift record per page,
   * sorted by magnitude descending then shiftDirection alphabetically.
   */
  export function diff(input: {
    readonly 'after': readonly PageSnapshotType[];
    readonly 'before': readonly PageSnapshotType[];
  }): LandingPageShift.Type[] {
    const { after, before } = input;

    const beforeMap = new Map<string, PageSnapshotType>();
    for (const snap of before) {
      beforeMap.set(snap.landingPageUrl ?? NULL_URL_KEY, snap);
    }

    const afterMap = new Map<string, PageSnapshotType>();
    for (const snap of after) {
      afterMap.set(snap.landingPageUrl ?? NULL_URL_KEY, snap);
    }

    const results: LandingPageShift.Type[] = [];

    // Pages present in after (new or changed)
    for (const [key, afterSnap] of afterMap) {
      const beforeSnap = beforeMap.get(key);

      const afterRate = afterSnap.approvedLeadRate;
      const beforeRate = beforeSnap?.approvedLeadRate ?? null;
      const beforeSampleSize = beforeSnap?.sampleSize ?? 0;

      const delta =
        afterRate !== null && beforeRate !== null ? afterRate - beforeRate : null;
      const magnitude = delta !== null ? Math.abs(delta) : 0;

      let direction: ShiftDirection;
      if (beforeSnap === undefined) {
        direction = 'new';
      } else if (delta === null) {
        direction = 'unchanged';
      } else if (delta > SHIFT_THRESHOLD) {
        direction = 'improved';
      } else if (delta < -SHIFT_THRESHOLD) {
        direction = 'declined';
      } else {
        direction = 'unchanged';
      }

      results.push({
        'afterApprovedLeadRate': afterRate,
        'afterSampleSize': afterSnap.sampleSize,
        'beforeApprovedLeadRate': beforeRate,
        'beforeSampleSize': beforeSampleSize,
        'deltaApprovedLeadRate': delta,
        'landingPageUrl': afterSnap.landingPageUrl,
        'magnitude': magnitude,
        'shiftDirection': direction
      });
    }

    // Pages only in before (dropped)
    for (const [key, beforeSnap] of beforeMap) {
      if (!afterMap.has(key)) {
        results.push({
          'afterApprovedLeadRate': null,
          'afterSampleSize': 0,
          'beforeApprovedLeadRate': beforeSnap.approvedLeadRate,
          'beforeSampleSize': beforeSnap.sampleSize,
          'deltaApprovedLeadRate': null,
          'landingPageUrl': beforeSnap.landingPageUrl,
          'magnitude': 0,
          'shiftDirection': 'dropped'
        });
      }
    }

    results.sort((a, b) => {
      const byMag = b.magnitude - a.magnitude;
      if (byMag !== 0) {return byMag;}
      return a.shiftDirection.localeCompare(b.shiftDirection);
    });

    return results;
  }

}
