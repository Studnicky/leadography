/**
 * Jaccard-based property fingerprint for vendor identification.
 *
 * `score({ keysA, keysB })` computes the Jaccard similarity coefficient
 * between two key sets. `rank({ keys, candidates })` scores every candidate
 * and returns them sorted highest-first, letting the caller identify the
 * most likely vendor from an observed set of column names.
 *
 * @module
 */

/**
 * Jaccard property fingerprint for vendor identification.
 */
export namespace PropertyFingerprint {

  /** Options for `score`. */
  type ScoreOptsType = {
    'keysA': string[];
    'keysB': string[];
  };

  /** Options for `rank`. */
  type RankOptsType = {
    /** Known candidate key sets keyed by vendor/model identifier. */
    'candidates': Map<string, string[]>;
    /** Observed column names to match against candidates. */
    'keys': string[];
  };

  /** Single entry in the ranked result list. */
  export type RankEntryType = {
    'id': string;
    'score': number;
  };

  // ── Public API ─────────────────────────────────────────────────────────

  /**
   * Computes the Jaccard similarity between two key sets.
   *
   * Returns a value in `[0, 1]`. Returns `0` when both sets are empty.
   *
   * @example
   * ```typescript
   * PropertyFingerprint.score({ keysA: ['a', 'b', 'c'], keysB: ['b', 'c', 'd'] });
   * // → 0.5  (|{b,c}| / |{a,b,c,d}|)
   * ```
   */
  export function score(opts: ScoreOptsType): number {
    const setA = new Set(opts.keysA);
    const setB = new Set(opts.keysB);
    let intersectionSize = 0;
    let unionSize = setA.size;
    setB.forEach((k) => {
      if (setA.has(k)) {
        intersectionSize += 1;
      } else {
        unionSize += 1;
      }
    });
    return unionSize === 0 ? 0 : intersectionSize / unionSize;
  }

  /**
   * Scores every candidate against `keys` and returns entries sorted
   * by Jaccard similarity descending (highest-scoring vendor first).
   */
  export function rank(opts: RankOptsType): RankEntryType[] {
    const results: RankEntryType[] = [];
    opts.candidates.forEach((candidateKeys, id) => {
      results.push({
        'id': id,
        'score': score({ 'keysA': opts.keys, 'keysB': candidateKeys })
      });
    });
    results.sort((a, b) => { return b.score - a.score; });
    return results;
  }
}
