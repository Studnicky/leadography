/**
 * Pure translation between W3C SPARQL Results JSON / N-Quads wire formats
 * and the framework's canonical triple + binding shapes.
 *
 * Shared by HTTP graph adapters so the parsing logic lives in exactly one
 * place. No I/O, no instance state — every method is referentially transparent.
 *
 * @module
 */

import { BaseError } from '@studnicky/errors';
import { Parser } from 'n3';

import type { QuadPatternType, RdfTripleType } from './types/RdfTripleType.js';
import type { BindingValueType, SparqlBindingType } from './types/SparqlBindingType.js';
import type { SparqlBindingEntryType, SparqlResultsJsonType } from './types/SparqlResultsJsonType.js';

import { GraphError } from './errors/GraphError.js';

export class SparqlResultsCodec {
  /** Structural predicate for a single binding entry (SPARQL Results JSON). */
  static isSparqlBindingEntry(candidate: unknown): candidate is SparqlBindingEntryType {
    if (candidate === null || typeof candidate !== 'object') {
      return false;
    }
    return typeof Reflect.get(candidate, 'type') === 'string'
      && typeof Reflect.get(candidate, 'value') === 'string';
  }

  /** Structural predicate for SPARQL Results JSON (W3C spec shape). */
  static isSparqlResultsJson(candidate: unknown): candidate is SparqlResultsJsonType {
    if (candidate === null || typeof candidate !== 'object') {
      return false;
    }
    if ('boolean' in candidate && typeof Reflect.get(candidate, 'boolean') !== 'boolean') {
      return false;
    }
    if ('results' in candidate) {
      const results: unknown = Reflect.get(candidate, 'results');
      if (results === null || typeof results !== 'object') {
        return false;
      }
      if (!Array.isArray(Reflect.get(results, 'bindings'))) {
        return false;
      }
    }
    return true;
  }

  /** Parse an N-Quads document into canonical triples. Throws GraphError on malformed input. */
  static parseNQuadsToTriples(nquads: string): readonly RdfTripleType[] {
    if (nquads.trim().length === 0) {
      return [];
    }
    try {
      const parser = new Parser({ 'format': 'N-Quads' });
      const quads = parser.parse(nquads);
      return quads.map((quad) => {
        if (quad.graph.termType === 'NamedNode') {
          return { 'graph': quad.graph, 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
        }
        return { 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
      });
    }
    catch (err: unknown) {
      // A parse failure is malformed wire data — surface it, never mask as empty results.
      throw GraphError.create(
        `N-Quads parse failed: ${BaseError.toMessage(err)}`,
        err instanceof Error ? { 'cause': err } : undefined
      );
    }
  }

  /**
   * Translate a triple-pattern into an equivalent CONSTRUCT query so HTTP adapters
   * (which expose no native quad-pattern API) can answer `getTriples` over the wire.
   * Unbound pattern slots become SPARQL variables; bound slots are pinned to their
   * concrete term.
   */
  static patternToConstructQuery(pattern: QuadPatternType): string {
    const subject = pattern.subject !== undefined
      ? SparqlResultsCodec.termToSparqlNode(pattern.subject)
      : '?s';
    const predicate = pattern.predicate !== undefined
      ? SparqlResultsCodec.termToSparqlNode(pattern.predicate)
      : '?p';
    const object = pattern.object !== undefined
      ? SparqlResultsCodec.termToTurtle(pattern.object)
      : '?o';
    const triple = `${subject} ${predicate} ${object} .`;
    const where = pattern.graph !== undefined && pattern.graph !== null
      ? `GRAPH <${pattern.graph.value}> { ${triple} }`
      : triple;
    return `CONSTRUCT { ${subject} ${predicate} ${object} } WHERE { ${where} }`;
  }

  /** Serialize a subject/predicate term to a SPARQL node (NamedNode or BlankNode). */
  static termToSparqlNode(term: { readonly 'termType': string, readonly 'value': string }): string {
    if (term.termType === 'BlankNode') {
      return `_:${term.value}`;
    }
    return `<${term.value}>`;
  }

  /** Serialize an RDF term to a Turtle node string (NamedNode / BlankNode / Literal). */
  static termToTurtle(
    term: {
      readonly 'datatype'?: undefined | { readonly 'value': string }
      readonly 'language'?: string | undefined
      readonly 'termType': string
      readonly 'value': string
    }
  ): string {
    if (term.termType === 'NamedNode') {
      return `<${term.value}>`;
    }
    if (term.termType === 'BlankNode') {
      return `_:${term.value}`;
    }
    const datatypeUri = term.datatype?.value;
    const lang = term.language;
    const escaped = term.value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    if (lang !== undefined && lang !== '') {
      return `"${escaped}"@${lang}`;
    }
    if (datatypeUri !== undefined && datatypeUri !== 'http://www.w3.org/2001/XMLSchema#string') {
      return `"${escaped}"^^<${datatypeUri}>`;
    }
    return `"${escaped}"`;
  }

  /** Translate SPARQL Results JSON binding rows to canonical bindings. */
  static translateSparqlBindings(raw: readonly Record<string, unknown>[]): readonly SparqlBindingType[] {
    const results = raw.map((row) => {
      const bindings: Record<string, BindingValueType> = {};
      const rowKeys = Object.keys(row);
      const rowKeysLen = rowKeys.length;
      for (let i = 0; i < rowKeysLen; i += 1) {
        const key = rowKeys[i];
        if (key === undefined) {
          continue;
        }
        const val: unknown = row[key];
        if (!SparqlResultsCodec.isSparqlBindingEntry(val)) {
          continue;
        }
        bindings[key] = SparqlResultsCodec.buildBindingValue(val);
      }
      return { 'bindings': bindings };
    });
    return results;
  }

  private static buildBindingValue(val: SparqlBindingEntryType): BindingValueType {
    const lang = val['xml:lang'];
    const dt = val.datatype;
    if (lang !== undefined && dt !== undefined) {
      return { 'datatype': dt, 'language': lang, 'type': val.type, 'value': val.value };
    }
    if (lang !== undefined) {
      return { 'language': lang, 'type': val.type, 'value': val.value };
    }
    if (dt !== undefined) {
      return { 'datatype': dt, 'type': val.type, 'value': val.value };
    }
    return { 'type': val.type, 'value': val.value };
  }
}
