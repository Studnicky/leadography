/**
 * EvidencePayload — the sole input type for the NarrativeComposer.
 *
 * A frozen snapshot of deterministic evidence computed upstream. The
 * NarrativeComposer may only describe and contextualise the fields present
 * here — it never reads the graph, fold, or any external data source.
 *
 * @module
 */

// ── Namespace ────────────────────────────────────────────────────────────────

/**
 * Namespace containing the deterministic evidence snapshot type passed to
 * the NarrativeComposer.
 *
 * GATING INVARIANT: `EvidencePayload.Type` is the exclusive input boundary.
 * The composer may only describe evidence it has been handed via this type.
 */
export namespace EvidencePayload {

  /** Deterministic evidence snapshot for a single traffic pocket. */
  export type Type = {
    /** Statistical confidence in the quality assessment for this pocket, in [0, 1]. */
    'confidence': number;
    /** Missing signal names — empty array when all signals are populated. */
    'dataGaps': string[];
    /** Number of records that produced this evidence. */
    'sampleSize': number;
    /** Per-dimension signals — all seven are required, each in [0, 1]. */
    'signals': {
      'companyDiversity': number;
      'engagementDepth': number;
      'geographicSpread': number;
      'industryFocus': number;
      'occupationDiversity': number;
      'seniorityConcentration': number;
      'tenureVariance': number;
    };
    /**
     * Four-tier classification: 1 = emerging, 2 = developing,
     * 3 = established, 4 = saturated.
     */
    'tier': 1 | 2 | 3 | 4;
  };

}
