/**
 * ExperimentAnalysisVocab — canonical human-readable label for each
 * experiment analysis type, shared between ExperimentsPanel (its run
 * buttons) and MyrmPanel (its live-status line for an in-flight run) so
 * both name a run identically.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

const LABELS: Record<Protocol.ExperimentAnalysisType, string> = {
  'creative': 'Creative Correlation',
  'holdout': 'Holdout Suggestions',
  'landing': 'Landing Page Diff'
};

export class ExperimentAnalysisVocab {
  static label(analysis: Protocol.ExperimentAnalysisType): string {
    const result = LABELS[analysis];
    return result;
  }
}
