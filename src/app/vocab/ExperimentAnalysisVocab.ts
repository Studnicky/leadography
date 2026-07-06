/**
 * ExperimentAnalysisVocab — canonical human-readable label for each
 * experiment enrichment type, shared between ExperimentsPanel and MyrmPanel
 * so status and refresh actions use the same names.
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
    'action': 'Refresh holdout enrichment',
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
