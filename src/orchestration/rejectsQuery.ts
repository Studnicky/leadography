/**
 * rejectsQuery — SPARQL query against the dead-letter named graph.
 *
 * Fetches rejected-row captures written by `RejectsGraph.write` and returns
 * structured entries plus an in-memory aggregation by reason and by stage so
 * Myrm can explain "what's wrong and how often" without a GROUP BY subquery.
 *
 * The dead-letter graph is populated with records of the form:
 *   ?reject rdf:type     leadography:entity:reject
 *   ?reject rejectReason "…"
 *   ?reject rejectStage  "…"
 *   …
 *
 * Filter options:
 *   `limit`         — cap the returned entry count (default 200).
 *   `stage`         — exact stage name to filter on (e.g. 'load', 'reify').
 *   `reasonContains` — case-insensitive substring the reason must contain.
 *
 * Never throws — returns an empty result on any failure, mirroring LineageQuery.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { GraphStoreAdapterInterface } from '../graph/types/GraphStoreAdapterInterface.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';

const DEFAULT_LIMIT = 200;

/** Options for a rejects query. All fields are optional. */
type RejectsQueryOptsType = {
  /** Cap on the number of entries returned. Defaults to 200. */
  'limit'?: number;
  /** Case-insensitive substring that the reject reason must contain. */
  'reasonContains'?: string;
  /** Exact stage name to filter on (e.g. 'load', 'reify'). */
  'stage'?: string;
};

/**
 * SPARQL-based query over the dead-letter named graph.
 *
 * `run(graphStore, opts?)` — fetches reject records from the dead-letter graph
 * and returns structured entries plus reason/stage aggregation counts.
 */
export class RejectsQuery {

  /**
   * Build the SPARQL SELECT for the dead-letter graph.
   *
   * Uses a raw query string (SparqlBuilder does not support GROUP BY / HAVING).
   * All predicate IRIs are expanded inline so the query is self-contained.
   */
  static buildQuery(opts: RejectsQueryOptsType): string {
    const limit = Math.max(1, opts.limit ?? DEFAULT_LIMIT);
    const filterClauses: string[] = [];

    if (typeof opts.stage === 'string' && opts.stage.length > 0) {
      const escaped = opts.stage.replace(/"/g, '\\"');
      filterClauses.push(`FILTER(?stage = "${escaped}")`);
    }
    if (typeof opts.reasonContains === 'string' && opts.reasonContains.length > 0) {
      const escaped = opts.reasonContains.replace(/"/g, '\\"').replace(/\\/g, '\\\\');
      filterClauses.push(`FILTER(CONTAINS(LCASE(?reason), LCASE("${escaped}")))`);
    }

    const filters = filterClauses.length > 0 ? `\n    ${filterClauses.join('\n    ')}` : '';

    return `
SELECT ?reason ?stage ?fileId ?rowIndex ?detectedModel
WHERE {
  GRAPH <${LeadographyIris.deadLetterGraph}> {
    ?reject <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${LeadographyIris.rejectClass}> .
    ?reject <${LeadographyIris.rejectReasonPred}> ?reason .
    ?reject <${LeadographyIris.rejectStagePred}> ?stage .
    ?reject <${LeadographyIris.rejectFileIdPred}> ?fileId .
    ?reject <${LeadographyIris.rejectRowIndexPred}> ?rowIndex .
    ?reject <${LeadographyIris.rejectDetectedModelPred}> ?detectedModel .${filters}
  }
}
LIMIT ${limit}
`.trim();
  }

  /**
   * Execute the dead-letter query and return structured entries + aggregation.
   *
   * Returns an empty result when the graph store is unavailable, when no rejects
   * are present, or when the query fails — matching LineageQuery's error contract.
   */
  static async run(
    graphStore: GraphStoreAdapterInterface,
    opts: RejectsQueryOptsType = {}
  ): Promise<Protocol.ExplainBadDataResultType> {
    const query = RejectsQuery.buildQuery(opts);

    let queryResult: Awaited<ReturnType<typeof graphStore.sparqlSelect>> | null = null;
    try {
      queryResult = await graphStore.sparqlSelect(query);
    } catch { /* default null */ }

    if (queryResult === null || !queryResult.success || queryResult.data === null) {
      return RejectsQuery.emptyResult();
    }

    const entries: Protocol.RejectEntryType[] = [];
    const reasonCounts = new Map<string, number>();
    const stageCounts = new Map<string, number>();

    for (const binding of queryResult.data) {
      const bm = binding.bindings;
      const reasonV = bm['reason'];
      const stageV = bm['stage'];
      const fileIdV = bm['fileId'];
      const rowIndexV = bm['rowIndex'];
      const detectedModelV = bm['detectedModel'];

      if (reasonV === undefined || stageV === undefined) {
        continue;
      }

      const reason = reasonV.value;
      const stage = stageV.value;
      const fileId = fileIdV?.value ?? '';
      const rowIndex = rowIndexV !== undefined ? Number(rowIndexV.value) : -1;
      const detectedModel = detectedModelV?.value ?? 'unknown';

      entries.push({ 'detectedModel': detectedModel, 'fileId': fileId, 'reason': reason, 'rowIndex': rowIndex, 'stage': stage });

      reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
      stageCounts.set(stage, (stageCounts.get(stage) ?? 0) + 1);
    }

    const byReason: Record<string, number> = {};
    for (const [k, v] of reasonCounts) {
      byReason[k] = v;
    }
    const byStage: Record<string, number> = {};
    for (const [k, v] of stageCounts) {
      byStage[k] = v;
    }

    return {
      'aggregation': { 'byReason': byReason, 'byStage': byStage },
      'entries': entries,
      'total': entries.length
    };
  }

  private static emptyResult(): Protocol.ExplainBadDataResultType {
    return {
      'aggregation': { 'byReason': {}, 'byStage': {} },
      'entries': [],
      'total': 0
    };
  }

}
