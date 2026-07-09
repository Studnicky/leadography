/**
 * Shared scoring primitives for VectorStore implementations.
 *
 * @module
 */

import type { MetadataFilterType } from './types/MetadataFilterType.js';
import type { ScoredItemType } from './types/ScoredItemType.js';

export type ScorableCandidateType = {
  readonly 'id': string;
  readonly 'metadata'?: Readonly<Record<string, boolean | number | string>> | undefined;
  readonly 'text'?: string | undefined;
  readonly 'vector': Float32Array;
};

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function passesFilter(
  metadata: Readonly<Record<string, boolean | number | string>> | undefined,
  filter: MetadataFilterType | undefined
): boolean {
  if (filter === undefined) {return true;}
  if (metadata === undefined) {return false;}
  for (const key of Object.keys(filter)) {
    if (metadata[key] !== filter[key]) {return false;}
  }
  return true;
}

/**
 * Scores every candidate against `queryVector` by cosine similarity, applies
 * `filter`, and returns the top `topK` results sorted by descending score.
 */
export function rankAndSlice(
  candidates: Iterable<ScorableCandidateType>,
  queryVector: Float32Array,
  filter: MetadataFilterType | undefined,
  topK: number
): ScoredItemType[] {
  const scored: ScoredItemType[] = [];
  for (const candidate of candidates) {
    if (!passesFilter(candidate.metadata, filter)) {
      continue;
    }
    scored.push({
      'id': candidate.id,
      'metadata': candidate.metadata,
      'score': cosine(queryVector, candidate.vector),
      'text': candidate.text
    });
  }
  scored.sort((a, b) => {
    return b.score - a.score;
  });
  return scored.slice(0, topK);
}
