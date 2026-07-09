/**
 * EntityCandidateIndex — Stage-1 ANN embedding blocking for entity resolution.
 *
 * ROLE: candidate generation only. This component is NOT a decision engine.
 * It returns the top-K IRIs whose embeddings are most similar to a query text,
 * providing the pre-filtered candidate set for the Stage-2 judge (local LLM).
 *
 * ## How Stage-0 + Stage-1 compose (caller responsibility)
 *
 *   1. Stage-0 — symbolic exact-match (free, O(1)):
 *      Try a trie/map lookup on known labels.
 *      If a unique IRI is returned with high confidence → done, skip Stage-1.
 *
 *   2. Stage-1 — ANN embedding blocking (this class):
 *      On exact-match miss, call `findCandidates(label, topK)`.
 *      Returns up to `topK` `{ iri, score }` pairs sorted by cosine similarity,
 *      descending. Scores can be low; return them regardless — the judge filters.
 *
 *   3. Stage-2 — local-LLM judge (ResolutionNode):
 *      Receives the `topK` candidates. Presents them as a numbered list.
 *      Model returns ONLY the index of the best match (or UNSURE).
 *
 * This class is domain-agnostic: it has no dependency on graph types or
 * NamedEntity schemas. The caller supplies records as
 * `{ iri: string; text: string }` — typically constructed by graph-side code
 * as `{ iri: concept.iri, text: prefLabel + ' ' + altLabels.join(' ') }`.
 *
 * Production wiring: an Ollama embedder (nomic-embed-text, 768-dim) + a persistent store.
 * Test wiring: deterministic stub embedder + `InMemoryVecStore`.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';

import type { EntityCandidateIndexConfigType } from './types/EntityCandidateIndexConfigType.js';
import type { EntityCandidateType } from './types/EntityCandidateType.js';
import type { EntityRecordType } from './types/EntityRecordType.js';
import type { VectorStoreInterface } from './types/VectorStoreInterface.js';

export class EntityCandidateIndex {
  readonly #collection: string;
  readonly #embedder: EmbedderInterface;
  readonly #store: VectorStoreInterface;

  constructor(embedder: EmbedderInterface, store: VectorStoreInterface, config: EntityCandidateIndexConfigType = {}) {
    this.#embedder = embedder;
    this.#store = store;
    this.#collection = config.collection ?? 'entity-candidates';
  }

  /**
   * Initialize the backing collection. Must be called once before `index()` or
   * `findCandidates()`. Safe to call multiple times (idempotent via `createCollection`).
   */
  async connect(): Promise<void> {
    await this.#store.connect();
    await this.#store.createCollection(this.#collection, this.#embedder.dimensions);
  }

  /** Tear down the backing store. */
  async disconnect(): Promise<void> {
    await this.#store.disconnect();
  }

  /**
   * Embed each record's text and upsert into the VectorStore keyed by IRI.
   * Idempotent: re-indexing the same IRI overwrites the existing entry (no duplicates).
   * Safe to call incrementally as the concept corpus grows.
   */
  async index(records: readonly EntityRecordType[]): Promise<void> {
    if (records.length === 0) {
      return;
    }

    const vectors = await this.#embedder.embedBatch(records.map((record) => {
      const result = record.text;
      return result;
    }));
    const items = records.map((record, index) => {
      const numbers = vectors[index];
      return {
        'id': record.iri,
        'text': record.text,
        'vector': new Float32Array(numbers ?? [])
      };
    });

    await this.#store.upsert(this.#collection, items);
  }

  /**
   * Embed `queryText` and return the top-K nearest neighbours from the index,
   * sorted by cosine similarity descending.
   *
   * Returns candidates without a score threshold: low-scoring results are included
   * so the Stage-2 judge can decide. The caller must pass a meaningful `topK`
   * (typically 3–10) to bound the judge's candidate set.
   *
   * @param queryText  The surface-form text to resolve (e.g. an extracted label).
   * @param topK       Maximum number of candidates to return.
   * @returns          Up to `topK` `{ iri, score }` pairs, descending by score.
   */
  async findCandidates(queryText: string, topK: number): Promise<readonly EntityCandidateType[]> {
    const numbers = await this.#embedder.embed(queryText);
    const queryVector = new Float32Array(numbers);
    const results = await this.#store.query(this.#collection, queryVector, topK);
    return results.map((item) => {
      return { 'iri': item.id, 'score': item.score };
    });
  }

  /**
   * Return the top-K nearest neighbours using the ALREADY-STORED vector for `iri`.
   *
   * Does NOT call the embedder — the vector was stored during `index()`.
   * Throws if `iri` has not been indexed.
   *
   * @param iri   The IRI whose stored vector is used as the query.
   * @param topK  Maximum number of candidates to return.
   * @returns     Up to `topK` `{ iri, score }` pairs, descending by score.
   */
  async findCandidatesById(iri: string, topK: number): Promise<readonly EntityCandidateType[]> {
    const results = await this.#store.queryById(this.#collection, iri, topK);
    return results.map((item) => {
      return { 'iri': item.id, 'score': item.score };
    });
  }

  /**
   * Batch form of `findCandidatesById`: resolves the top-K neighbours for
   * every iri in one store round-trip instead of one per iri. Iris with no
   * stored vector are omitted from the result map.
   *
   * @param iris   The IRIs whose stored vectors are used as queries.
   * @param topK   Maximum number of candidates to return per iri.
   * @returns      A map from each found iri to its up-to-`topK` candidates.
   */
  async findCandidatesByIds(iris: readonly string[], topK: number): Promise<ReadonlyMap<string, readonly EntityCandidateType[]>> {
    const results = await this.#store.queryByIds(this.#collection, iris, topK);
    const output = new Map<string, readonly EntityCandidateType[]>();
    for (const [iri, scored] of results) {
      output.set(iri, scored.map((item) => {
        return { 'iri': item.id, 'score': item.score };
      }));
    }
    return output;
  }
}
