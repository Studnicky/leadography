/**
 * QueryGraphHandler — ad hoc filtered/grouped query over one entity type
 * (F-Y-13a infrastructure). Builds a `SparqlBuilder.select()` query from a
 * Myrm-facing entityType + predicate filters, executes it against the real
 * data graph, and optionally aggregates rows by one property worker-side
 * (`SparqlBuilder` has no GROUP BY support — Comunica's SPARQL 1.1 aggregate
 * forms are out of this builder's injection-proof scope, see SparqlBuilder's
 * own module comment).
 *
 * Infrastructure only: the Myrm capability (enum entry, executor branch,
 * prompt wiring) that calls this is a separate, later change.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';

import { SparqlBuilder } from '../graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../graph/sparql/SparqlTerm.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { RecordTypeClass } from '../ontology/RecordTypeClass.js';

class Lit {
  /** SPARQL string-escape, mirroring SparqlBuilder/SparqlTerm's own private escapeLit. */
  static escape(value: string): string {
    const result = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return result;
  }
}

class Contains {
  static filter(v: SparqlTerm.VariableTermType, value: string): SparqlTerm.FilterExprType {
    return { 'sparql': `FILTER(CONTAINS(STR(?${v.value}), "${Lit.escape(value)}"))`, 'type': 'filterExpr' };
  }
}

class Predicate {
  /** Derives a short, readable column label from a predicate IRI's final `:` or `/` segment. */
  static label(predicateIri: string, index: number): string {
    const lastColon = predicateIri.lastIndexOf(':');
    const lastSlash = predicateIri.lastIndexOf('/');
    const cut = Math.max(lastColon, lastSlash);
    const segment = cut >= 0 ? predicateIri.slice(cut + 1) : predicateIri;
    return segment.length > 0 ? segment : `filter${String(index)}`;
  }
}

const DEFAULT_LIMIT = 100;

export namespace QueryGraphHandler {

  export type RunInputType = {
    'entityType': string;
    'filters': Protocol.QueryGraphFilterType[];
    'graphStore': TieredGraphStore;
    'groupBy'?: string;
    'limit'?: number;
  };

  export type RunResultType = {
    'columns': string[];
    'rows': Protocol.InsightRowType[];
  };

  export async function run(input: RunInputType): Promise<RunResultType> {
    const { entityType, filters, graphStore, groupBy, limit } = input;

    const classIri = RecordTypeClass.resolve(entityType);
    if (classIri === null) {
      return { 'columns': [], 'rows': [] };
    }

    const record = SparqlTerm.variable('record');
    const triples: SparqlTerm.TriplePatternType[] = [
      { 'object': SparqlTerm.iri(classIri), 'predicate': SparqlTerm.iri(`${LeadographyIris.RDF}type`), 'subject': record }
    ];
    const filterExprs: SparqlTerm.FilterExprType[] = [];
    const filterVars: { 'label': string; 'variable': SparqlTerm.VariableTermType }[] = [];

    filters.forEach((f, i) => {
      const fVar = SparqlTerm.variable(`f${String(i)}`);
      triples.push({ 'object': fVar, 'predicate': SparqlTerm.iri(f.predicate), 'subject': record });
      filterExprs.push(
        f.operator === 'eq'
          ? SparqlTerm.filterStrEq(fVar, SparqlTerm.lit(f.value))
          : Contains.filter(fVar, f.value)
      );
      filterVars.push({ 'label': Predicate.label(f.predicate, i), 'variable': fVar });
    });

    const optionals: SparqlTerm.OptionalBlockType[] = [];
    const groupVar = SparqlTerm.variable('group');
    if (groupBy !== undefined) {
      optionals.push({ 'triples': [{ 'object': groupVar, 'predicate': SparqlTerm.iri(groupBy), 'subject': record }] });
    }

    const query = SparqlBuilder.select({
      'graph': SparqlTerm.iri(LeadographyIris.dataGraph),
      'variables': groupBy !== undefined
        ? [record, groupVar, ...filterVars.map((fv) => { const result = fv.variable;
          return result; })]
        : [record, ...filterVars.map((fv) => { const result = fv.variable;
          return result; })],
      'where': {
        'filters': filterExprs,
        'optionals': optionals,
        'triples': triples
      }
    });

    const result = await graphStore.sparqlSelect(query);
    const bindingsList = result.data ?? [];

    if (groupBy === undefined) {
      const cap = limit ?? DEFAULT_LIMIT;
      const columns = ['record', ...filterVars.map((fv) => { const result = fv.label;
        return result; })];
      const rows: Protocol.InsightRowType[] = bindingsList.slice(0, cap).map((binding) => {
        const row: Protocol.InsightRowType = { 'record': binding.bindings['record']?.value ?? null };
        for (const fv of filterVars) {
          row[fv.label] = binding.bindings[fv.variable.value]?.value ?? null;
        }
        return row;
      });
      return { 'columns': columns, 'rows': rows };
    }

    // Aggregate worker-side: count + first-seen group value per distinct key.
    const order: string[] = [];
    const counts = new Map<string, number>();
    const firstSeen = new Map<string, null | string>();
    for (const binding of bindingsList) {
      const groupBinding = binding.bindings['group'];
      const key = groupBinding?.value ?? '';
      if (!counts.has(key)) {
        order.push(key);
        firstSeen.set(key, groupBinding?.value ?? null);
      }
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const cap = limit ?? DEFAULT_LIMIT;
    const rows: Protocol.InsightRowType[] = order.slice(0, cap).map((key) => {
      return { 'count': counts.get(key) ?? 0, 'group': firstSeen.get(key) ?? null };
    });
    return { 'columns': ['group', 'count'], 'rows': rows };
  }

}
