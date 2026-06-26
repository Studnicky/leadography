/**
 * Disagreement scoring — balanced-split support-vs-refute source metric.
 *
 * Disagreement is the complement of coherence: it measures how much distinct
 * sources DISAGREE about a concept, not merely how many agree.
 *
 * Formula (balanced-split):
 *
 *   disagreement = 2 × min(supportSources, refuteSources)
 *                  ────────────────────────────────────────
 *                       max(1, opinionatedSources)
 *
 *   Range: [0, 1].
 *   - All sources agree (one side only) → 0   (no split, no contest)
 *   - Perfectly balanced split          → 1   (maximum contest)
 *   - No opinionated sources            → 0   (default — nothing to contest)
 *
 * Ported from DisagreementQueries.computeDisagreement. The SPARQL string
 * builder is not included — only the pure arithmetic function.
 */

/**
 * Pure disagreement arithmetic, namespaced to match the module name.
 *
 * A 3-vs-0 split → 0; a 2-vs-2 split → 1; a 3-vs-1 split → 0.5.
 */
export namespace Disagreement {
  /**
   * Compute the disagreement score from raw source counts.
   *
   * Formula: 2 × min(supportSources, refuteSources) / max(1, opinionatedSources)
   *
   * @param supportSources - DISTINCT source count with stance "support"
   * @param refuteSources  - DISTINCT source count with stance "refute"
   * @returns disagreement score in [0, 1]
   */
  export function computeDisagreement(supportSources: number, refuteSources: number): number {
    const opinionated = supportSources + refuteSources;
    if (opinionated === 0) {
      return 0;
    }
    return (2 * Math.min(supportSources, refuteSources)) / opinionated;
  }
}
