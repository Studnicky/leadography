/**
 * ExperimentAnalysisVocab — canonical human-readable label for each
 * experiment analysis type, shared between ExperimentsPanel (its run
 * buttons) and MyrmPanel (its live-status line for an in-flight run) so
 * both name a run identically.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

type ExperimentAnalysisEntryType = {
  readonly 'action': string;
  readonly 'analysis': Protocol.ExperimentAnalysisType;
  readonly 'label': string;
  readonly 'meaning': string;
};

const ORDER: readonly Protocol.ExperimentAnalysisType[] = ['holdout', 'landing', 'creative'];

const MAP: ReadonlyMap<Protocol.ExperimentAnalysisType, Omit<ExperimentAnalysisEntryType, 'analysis'>> = new Map([
  ['creative', {
    'action': 'Compare creative signal',
    'label': 'Creative Correlation',
    'meaning': 'Find creative variants correlated with pocket quality.'
  }],
  ['holdout', {
    'action': 'Run holdout test',
    'label': 'Holdout Suggestions',
    'meaning': 'Suggest pockets to pause or isolate for validation.'
  }],
  ['landing', {
    'action': 'Compare landing pages',
    'label': 'Landing Page Diff',
    'meaning': 'Compare landing-page outcomes across pockets.'
  }]
]);

export class ExperimentAnalysisVocab {
  static all(): readonly ExperimentAnalysisEntryType[] {
    const result = ORDER.map((analysis) => {
      const entry = MAP.get(analysis);
      if (entry === undefined) { throw new Error(`ExperimentAnalysisVocab: unknown analysis "${analysis}"`); }
      return { ...entry, 'analysis': analysis };
    });
    return result;
  }

  static get(analysis: Protocol.ExperimentAnalysisType): ExperimentAnalysisEntryType {
    const entry = MAP.get(analysis);
    if (entry === undefined) { throw new Error(`ExperimentAnalysisVocab: unknown analysis "${analysis}"`); }
    return { ...entry, 'analysis': analysis };
  }

  static label(analysis: Protocol.ExperimentAnalysisType): string {
    const result = ExperimentAnalysisVocab.get(analysis).label;
    return result;
  }
}
