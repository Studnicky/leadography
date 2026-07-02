/**
 * StagePhase — the ingest pipeline stage phases.
 *
 * @module
 */

export const StagePhase = Object.freeze({
  'embedding': 'embedding',
  'error': 'error',
  'idle': 'idle',
  'loading': 'loading',
  'ready': 'ready',
  'reifying': 'reifying'
} as const);
