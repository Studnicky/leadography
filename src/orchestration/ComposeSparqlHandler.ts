/**
 * ComposeSparqlHandler — executes a Myrm-authored SPARQL 1.1 SELECT query
 * against the real data graph (F-Y-13 remediation).
 *
 * `SparqlBuilder` deliberately has no GROUP BY / aggregate support — its own
 * module comment routes cross-type aggregating queries to fixed-text SPARQL
 * templates in `presets.ts` instead, since those carry no injection risk
 * (constant IRI values, no user input). Myrm's compose-sparql capability is
 * the same shape: a query string that answers aggregations, multi-hop joins,
 * and predicate combinations `query-graph`'s bounded filter model cannot
 * express. The safety boundary here is not string-escaping (there is no
 * interpolated user value to escape) — it is `SparqlGuard`, which rejects any
 * query that is not a bounded, non-destructive, non-federated SELECT before
 * it ever reaches the graph store's Comunica engine.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';
import type { SparqlBindingType } from '../graph/types/SparqlBindingType.js';

const MAX_QUERY_LENGTH = 4000;
const MAX_LIMIT = 500;

/** SPARQL Update and federation keywords — none are ever valid in a Myrm-authored SELECT. */
const FORBIDDEN_KEYWORDS = ['INSERT', 'DELETE', 'DROP', 'CLEAR', 'LOAD', 'CREATE', 'COPY', 'MOVE', 'ADD', 'UPDATE', 'SERVICE'] as const;

const LIMIT_PATTERN = /\bLIMIT\s+(\d+)\b/i;
const SELECT_START_PATTERN = /^SELECT\b/i;

type GuardResultType =
  | { 'query': string; 'type': 'ok'; }
  | { 'reason': string; 'type': 'reject'; };

/**
 * Validates a Myrm-authored SPARQL query string before execution. Rejects
 * anything that is not a bounded, SELECT-only, non-federated query — the
 * authoritative safety boundary for the compose-sparql capability.
 */
class SparqlGuard {
  static check(query: string): GuardResultType {
    const trimmed = query.trim();

    if (trimmed.length === 0) {
      return { 'reason': 'query is empty', 'type': 'reject' };
    }
    if (trimmed.length > MAX_QUERY_LENGTH) {
      return { 'reason': `query exceeds the ${String(MAX_QUERY_LENGTH)}-character length cap`, 'type': 'reject' };
    }
    if (!SELECT_START_PATTERN.test(trimmed)) {
      return { 'reason': 'query must start with SELECT — PREFIX declarations and non-SELECT forms are not supported', 'type': 'reject' };
    }

    const forbidden = FORBIDDEN_KEYWORDS.find((keyword) => {
      const pattern = new RegExp(`\\b${keyword}\\b`, 'i');
      return pattern.test(trimmed);
    });
    if (forbidden !== undefined) {
      return { 'reason': `query contains forbidden keyword "${forbidden}" — only non-destructive, non-federated SELECT queries are allowed`, 'type': 'reject' };
    }

    const limitMatch = LIMIT_PATTERN.exec(trimmed);
    if (limitMatch === null) {
      return { 'reason': `query must include a LIMIT clause of ${String(MAX_LIMIT)} or fewer`, 'type': 'reject' };
    }
    const limitValue = Number.parseInt(limitMatch[1] ?? '', 10);
    if (!Number.isFinite(limitValue) || limitValue > MAX_LIMIT) {
      return { 'reason': `query's LIMIT exceeds the ceiling of ${String(MAX_LIMIT)}`, 'type': 'reject' };
    }

    return { 'query': trimmed, 'type': 'ok' };
  }
}

// ── XSD numeric datatype IRIs — mirrors Insights.ts's binding→value projection ──

const XSD_DECIMAL = 'http://www.w3.org/2001/XMLSchema#decimal';
const XSD_DOUBLE = 'http://www.w3.org/2001/XMLSchema#double';
const XSD_FLOAT = 'http://www.w3.org/2001/XMLSchema#float';
const XSD_INTEGER = 'http://www.w3.org/2001/XMLSchema#integer';

function isNumericXsd(datatype: string): boolean {
  return datatype === XSD_DECIMAL || datatype === XSD_DOUBLE || datatype === XSD_FLOAT || datatype === XSD_INTEGER;
}

/** Projects SPARQL bindings into typed rows and derives the column list, since compose-sparql's variable list is not known ahead of time. */
class BindingProjection {
  /** Ordered, deduplicated union of every variable bound across all rows — first-seen order. */
  static columns(bindings: readonly SparqlBindingType[]): string[] {
    const seen: string[] = [];
    const seenSet = new Set<string>();
    for (const binding of bindings) {
      for (const key of Object.keys(binding.bindings)) {
        if (!seenSet.has(key)) {
          seen.push(key);
          seenSet.add(key);
        }
      }
    }
    return seen;
  }

  static toRow(binding: SparqlBindingType, columns: readonly string[]): Protocol.InsightRowType {
    const row: Protocol.InsightRowType = {};
    for (const col of columns) {
      const bv = binding.bindings[col];
      if (bv === undefined) {
        row[col] = null;
        continue;
      }
      if (bv.datatype !== undefined && isNumericXsd(bv.datatype)) {
        const parsed = Number.parseFloat(bv.value);
        row[col] = Number.isNaN(parsed) ? null : parsed;
        continue;
      }
      row[col] = bv.value;
    }
    return row;
  }
}

export namespace ComposeSparqlHandler {

  export type RunInputType = {
    /** Null when the graph store has not been constructed yet (no reify phase has run). */
    'graphStore': TieredGraphStore | null;
    'query': string;
  };

  export type RunResultType = {
    'columns': string[];
    'error': string | null;
    'rows': Protocol.InsightRowType[];
  };

  /**
   * Guards and executes a Myrm-authored SPARQL SELECT query. The guard check
   * runs before graph-store readiness is checked — a malformed or destructive
   * query is rejected on its own merits regardless of ingest state. Never
   * throws — a rejected guard, an absent store, or a failed execution all
   * return a populated `error` with empty columns/rows.
   */
  export async function run(input: RunInputType): Promise<RunResultType> {
    const { graphStore, query } = input;

    const guarded = SparqlGuard.check(query);
    if (guarded.type === 'reject') {
      return { 'columns': [], 'error': guarded.reason, 'rows': [] };
    }

    if (graphStore === null) {
      return { 'columns': [], 'error': 'graph store is not ready yet', 'rows': [] };
    }

    const sparqlResult = await graphStore.sparqlSelect(guarded.query);
    if (!sparqlResult.success || sparqlResult.data === null) {
      return { 'columns': [], 'error': sparqlResult.error?.message ?? 'compose-sparql: query execution failed', 'rows': [] };
    }

    const columns = BindingProjection.columns(sparqlResult.data);
    const rows = sparqlResult.data.map((binding) => { const row = BindingProjection.toRow(binding, columns); return row; });
    return { 'columns': columns, 'error': null, 'rows': rows };
  }

}
