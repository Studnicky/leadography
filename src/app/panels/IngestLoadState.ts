/**
 * IngestLoadState — whether the ingest pipeline is still actively streaming
 * records, so a panel's empty collection can be told apart from a
 * genuinely-empty one.
 *
 * Drilldown/Ask/Insight/Experiment/Timeline each carry their own
 * `ProjectionStatusType` because each is a discrete query round-trip (a
 * dispatch, then a matching result event). Pockets, anomalies, data gaps,
 * and rejects have no such round-trip — they populate continuously as a
 * side effect of `stage.phase`
 * moving through `loading`/`reifying` — so `stage.phase` is their equivalent
 * "still arriving" signal, per those panels' own module docs (`StageStatus`).
 * Tuning has no collection of its own, but its controls re-score
 * already-ingested data, so the same `isLoading` gate tells a user whether
 * that data is still arriving.
 *
 * @module
 */

import type { StagePhaseType } from '../machine/StagePhaseType.js';

export class IngestLoadState {
  /** True while records may still be arriving for the current ingest. */
  static isLoading(phase: StagePhaseType): boolean {
    const result = phase === 'loading' || phase === 'reifying';
    return result;
  }
}
