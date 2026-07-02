/**
 * StageProgressType — the progress counter shape for a single pipeline stage.
 *
 * @module
 */

export type StageProgressType = { 'processed': number; 'total': number | undefined } | null;
