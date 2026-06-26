/**
 * HybridSearch — fused dense-cosine ⊕ keyword retrieval (REQ-EMBED-5/6).
 *
 * Implements the HammerTime hybridSearch pattern: the dense arm performs cosine
 * kNN over InMemoryVecStore (or any VectorStoreInterface); the keyword arm runs
 * BM25 over a MiniSearch index. Results are fused via Reciprocal Rank Fusion
 * (RRF) with configurable per-arm weights and returned sorted by fused score.
 *
 * Both the VectorStoreInterface and the MiniSearch index are injected (DI) so
 * the implementation is backend-agnostic and trivially testable.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';
import type MiniSearch from 'minisearch';

import type { VectorStoreInterface } from './types/VectorStoreInterface.js';

export namespace HybridSearch {

  // =========================================================================
  // Types
  // =========================================================================

  export type HitType = {
    'id': string;
    'score': number;
    'text'?: string | undefined;
  };

  export type WeightsType = {
    'dense': number;
    'keyword': number;
  };

  export type QueryArgsType = {
    /** VectorStore collection name to search. */
    'collection': string;
    /** Embedder used to encode the query text into a vector. */
    'embedder': EmbedderInterface;
    /** Populated MiniSearch index whose documents share IDs with the VectorStore items. */
    'keywordIndex': MiniSearch;
    /** Natural-language query string. */
    'queryText': string;
    /** Maximum number of fused hits to return. */
    'topK': number;
    /** VectorStore backing the dense arm. */
    'vecStore': VectorStoreInterface;
    /**
     * Per-arm weight multipliers for RRF scoring.
     * Defaults to { dense: 0.7, keyword: 0.3 }.
     */
    'weights'?: WeightsType;
  };

  // =========================================================================
  // Private constants
  // =========================================================================

  const DEFAULT_WEIGHTS: WeightsType = { 'dense': 0.7, 'keyword': 0.3 };

  /**
   * RRF smoothing constant. Rank-biases the reciprocal: a higher k dampens
   * the advantage of the top-ranked item. 60 is the standard default.
   */
  const RRF_K = 60;

  // =========================================================================
  // query — public API
  // =========================================================================

  /**
   * Embed the query, retrieve candidates from both arms, fuse via RRF, and
   * return the top-K results sorted by fused score descending.
   *
   * Candidate fetch width is topK × 3 from each arm to give RRF enough
   * candidates for meaningful fusion. The final slice is topK.
   */
  export async function query(args: QueryArgsType): Promise<readonly HitType[]> {
    const collection = args.collection;
    const embedder = args.embedder;
    const keywordIndex = args.keywordIndex;
    const queryText = args.queryText;
    const topK = args.topK;
    const vecStore = args.vecStore;
    const weights = args.weights ?? DEFAULT_WEIGHTS;

    const fetchK = topK * 3;

    // ── Dense arm ───────────────────────────────────────────────────────────
    const rawVector = await embedder.embed(queryText);
    const queryVector = new Float32Array(rawVector);
    const denseResults = await vecStore.query(collection, queryVector, fetchK);

    // ── Keyword arm ─────────────────────────────────────────────────────────
    const keywordResults = keywordIndex.search(queryText);

    // ── RRF fusion ──────────────────────────────────────────────────────────
    const scores = new Map<string, number>();

    const denseLen = denseResults.length;
    for (let rank = 0; rank < denseLen; rank++) {
      const item = denseResults[rank];
      if (item === undefined) {
        continue;
      }
      const prev = scores.get(item.id) ?? 0;
      scores.set(item.id, prev + weights.dense / (rank + RRF_K));
    }

    const keywordLen = keywordResults.length;
    for (let rank = 0; rank < keywordLen; rank++) {
      const item = keywordResults[rank];
      if (item === undefined) {
        continue;
      }
      const id = String(item.id);
      const prev = scores.get(id) ?? 0;
      scores.set(id, prev + weights.keyword / (rank + RRF_K));
    }

    // ── Build text lookup from dense results (they carry stored text) ───────
    const textById = new Map<string, string>();
    for (const item of denseResults) {
      if (item.text !== undefined) {
        textById.set(item.id, item.text);
      }
    }

    // ── Sort by fused score and slice to topK ───────────────────────────────
    const hits: HitType[] = [];
    for (const [id, score] of scores) {
      hits.push({ 'id': id, 'score': score, 'text': textById.get(id) });
    }
    hits.sort((a, b) => {
      return b.score - a.score;
    });

    return hits.slice(0, topK);
  }
}
