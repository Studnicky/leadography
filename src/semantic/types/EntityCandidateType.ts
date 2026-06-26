/**
 * A candidate result from the EntityCandidateIndex: an IRI with its cosine similarity score.
 *
 * @module
 */

export type EntityCandidateType = {
  'iri': string;
  'score': number;
};
