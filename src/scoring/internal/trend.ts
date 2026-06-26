/**
 * Trend — velocity, acceleration, and time-bucket aggregation.
 *
 * Pure arithmetic functions for trending analysis over time-series mention counts.
 * No SPARQL, no logging, no external dependencies.
 *
 * `bucketize` accepts plain typed input records instead of SPARQL bindings —
 * the bucket-assignment math (Math.floor((t - windowStart) / bucketMs)) is
 * identical to the original; only the input shape changed.
 */

// ─────────────────────────────────────────────────────────────────────────────
// File-local types
// ─────────────────────────────────────────────────────────────────────────────

/** Internal bucket accumulator (mutable — not exported). */
type BucketEntryType = { 'counts': number[], 'label': string };

// ─────────────────────────────────────────────────────────────────────────────
// Trend namespace
// ─────────────────────────────────────────────────────────────────────────────

export namespace Trend {
  /** Options controlling the time-bucket window. */
  export type BucketOptionsType = {
    /** Total number of buckets covering the observation window. */
    'bucketCount': number
    /** Width of each bucket in milliseconds. */
    'bucketMs': number
    /** Current epoch time in milliseconds (right edge of the window). */
    'nowMs': number
  };

  /**
   * A plain event record for bucket aggregation.
   *
   * Replaces the original `SparqlBinding` input — callers construct these
   * directly from whatever source (API response, CSV, in-memory data).
   *
   * `key`         - unique key for grouping (e.g. topic IRI, entity ID, domain).
   * `label`       - optional human-readable label for the key.
   * `timestampMs` - epoch millisecond timestamp of the event.
   */
  export type BucketRecordType = {
    'key': string
    'label'?: string | undefined
    'timestampMs': number
  };

  /**
   * Compute the instantaneous acceleration (second difference) of a count series.
   *
   * acceleration = counts[n-1] - 2*counts[n-2] + counts[n-3]
   *
   * Returns 0 when the series has fewer than 3 elements.
   */
  export function acceleration(counts: readonly number[]): number {
    if (counts.length < 3) {
      return 0;
    }
    const n = counts.length;
    return (counts[n - 1] ?? 0) - 2 * (counts[n - 2] ?? 0) + (counts[n - 3] ?? 0);
  }

  /**
   * Aggregate event records into time buckets, grouped by key.
   *
   * Events outside the window [nowMs - bucketCount*bucketMs, nowMs) are dropped.
   * Bucket assignment: Math.floor((timestampMs - windowStart) / bucketMs).
   *
   * Records with no label fall back to using the key as the label.
   *
   * @param records - plain event records (replaces SparqlBinding[] input)
   * @param opts    - bucket window configuration
   * @returns map from key → { label, counts[] } where counts is length bucketCount
   */
  export function bucketize(
    records: readonly BucketRecordType[],
    opts: BucketOptionsType
  ): Map<string, BucketEntryType> {
    const { bucketCount, bucketMs, nowMs } = opts;
    const windowStart = nowMs - bucketCount * bucketMs;
    const result = new Map<string, BucketEntryType>();

    for (const record of records) {
      const { key, 'timestampMs': t } = record;
      const label = record.label ?? key;

      if (t < windowStart || t >= nowMs) {
        continue;
      }

      const bucketIndex = Math.floor((t - windowStart) / bucketMs);
      if (bucketIndex < 0 || bucketIndex >= bucketCount) {
        continue;
      }

      let entry = result.get(key);
      if (entry === undefined) {
        entry = { 'counts': new Array<number>(bucketCount).fill(0), 'label': label };
        result.set(key, entry);
      }

      const prev = entry.counts[bucketIndex] ?? 0;
      entry.counts[bucketIndex] = prev + 1;
    }

    return result;
  }

  /**
   * Compute the instantaneous velocity (first difference) of a count series.
   *
   * velocity = counts[n-1] - counts[n-2]
   *
   * Returns 0 when the series has fewer than 2 elements.
   */
  export function velocity(counts: readonly number[]): number {
    if (counts.length < 2) {
      return 0;
    }
    const n = counts.length;
    return (counts[n - 1] ?? 0) - (counts[n - 2] ?? 0);
  }
}
