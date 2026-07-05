/**
 * In-process N3 graph store adapter.
 *
 * Backs the hot tier of the TieredGraphStore with an in-memory n3.Store,
 * executing SPARQL via @comunica/query-sparql-rdfjs. All operations are
 * synchronous on the data plane; SPARQL execution is async via Comunica.
 *
 * `getTriples` is additionally backed by `TripleIndex`, a Map-based secondary
 * index keyed by (graph, subject), (graph, predicate), and
 * (graph, predicate+object) — the exact pattern shapes `GraphQuery`'s
 * per-record neighbor discovery issues thousands of times against a fully
 * loaded graph. The underlying n3.Store remains the single source of truth
 * (read directly via `rawStore`/SPARQL); the index is maintained in lockstep
 * on every mutation and only ever accelerates those exact shapes — any other
 * pattern falls through to `store.getQuads` unchanged, so `getTriples`'s
 * behavior is identical for every input, just faster for the hot ones.
 *
 * @module
 */

import type { Quad_Graph } from '@rdfjs/types';

import { QueryEngine } from '@comunica/query-sparql-rdfjs';
import { BaseError } from '@studnicky/errors';
import { LogFault, Logger } from '@studnicky/logger';
import { DataFactory, Parser, type Quad, Store } from 'n3';

import type {
  GraphStoreAdapterInterface,
  QueryOptionsType
} from '../types/GraphStoreAdapterInterface.js';
import type { ModificationResultType, OperationResultType, QueryResultType } from '../types/OperationResultType.js';
import type { QuadPatternType, RdfTripleType } from '../types/RdfTripleType.js';
import type { BindingValueType, SparqlBindingType } from '../types/SparqlBindingType.js';

import { GraphError } from '../errors/GraphError.js';

const engine = new QueryEngine();

const EMPTY_TRIPLES: readonly RdfTripleType[] = [];
const RDF_STAR_QUAD_TOKEN = '<<(';
const RDF_STAR_SUBJECT_ERROR = 'Disallowed triple term as subject';
const TERM_PARSE_SUBJECT = '<urn:leadography:graph:term-parser:subject>';
const TERM_PARSE_PREDICATE = '<urn:leadography:graph:term-parser:predicate>';

/** Composite key joining a predicate and object value for the predicate+object index. */
function predicateObjectKey(predicateValue: string, objectValue: string): string {
  const result = `${predicateValue} ${objectValue}`;
  return result;
}

function graphTermFrom(term: Quad['object'], lineNumber: number): Quad_Graph {
  if (term.termType === 'NamedNode' || term.termType === 'BlankNode') {
    return term;
  }
  throw GraphError.create(`N3StoreAdapter RDF-star graph restore failed: invalid graph term ${term.termType} on line ${lineNumber}`);
}

class Term {
  static parse(termText: string, lineNumber: number): Quad['object'] {
    const parsed = new Parser({ 'format': 'N3' }).parse(`${TERM_PARSE_SUBJECT} ${TERM_PARSE_PREDICATE} ${termText} .`);
    const [quad] = parsed;
    if (quad === undefined || parsed.length !== 1) {
      throw GraphError.create(`N3StoreAdapter RDF-star graph restore failed: invalid term on line ${lineNumber}`);
    }
    return quad.object;
  }
}

class N3Triple {
  static parse(statement: string): Quad[] {
    const result = new Parser({ 'format': 'N3' }).parse(statement);
    return result;
  }
}

function stripTrailingDot(line: string, lineNumber: number): string {
  if (!line.endsWith('.')) {
    throw GraphError.create(`N3StoreAdapter RDF-star graph restore failed: expected statement terminator on line ${lineNumber}`);
  }
  return line.slice(0, -1).trimEnd();
}

class RdfStarWriterLine {
  static parse(line: string, lineNumber: number): Quad {
    try {
      const defaultGraphQuads = N3Triple.parse(line);
      const [quad] = defaultGraphQuads;
      if (quad !== undefined && defaultGraphQuads.length === 1) {
        return quad;
      }
    }
    catch {
      // Named-graph RDF-star lines are recovered below by parsing the graph term separately.
    }

    const body = stripTrailingDot(line, lineNumber);
    const graphStart = body.lastIndexOf(' ');
    if (graphStart === -1) {
      throw GraphError.create(`N3StoreAdapter RDF-star graph restore failed: missing graph term on line ${lineNumber}`);
    }

    const tripleText = body.slice(0, graphStart);
    const graphText = body.slice(graphStart + 1);
    const parsed = N3Triple.parse(`${tripleText} .`);
    const [quad] = parsed;
    if (quad === undefined || parsed.length !== 1) {
      throw GraphError.create(`N3StoreAdapter RDF-star graph restore failed: invalid triple on line ${lineNumber}`);
    }

    return DataFactory.quad(quad.subject, quad.predicate, quad.object, graphTermFrom(Term.parse(graphText, lineNumber), lineNumber));
  }
}

class WriterNQuadsWithRdfStar {
  static parse(payload: string): Quad[] {
    const nQuadsLines: string[] = [];
    const rdfStarQuads: Quad[] = [];
    const lines = payload.split(/\r?\n/);

    for (const [index, rawLine] of lines.entries()) {
      const line = rawLine.trim();
      if (line.length === 0) {
        continue;
      }
      if (line.includes(RDF_STAR_QUAD_TOKEN)) {
        rdfStarQuads.push(RdfStarWriterLine.parse(line, index + 1));
      }
      else {
        nQuadsLines.push(line);
      }
    }

    if (nQuadsLines.length === 0) {
      return rdfStarQuads;
    }

    const nQuads = new Parser({ 'format': 'N-Quads' }).parse(`${nQuadsLines.join('\n')}\n`);
    return [...nQuads, ...rdfStarQuads];
  }
}

/** Builds the `RdfTripleType` shape stored in `TripleIndex` and returned by `getTriples`. */
class IndexedTriple {
  /** Omits `graph` for the default graph — matches `getTriples`'s existing return shape exactly. */
  static to(
    subject: RdfTripleType['subject'],
    predicate: RdfTripleType['predicate'],
    object: RdfTripleType['object'],
    graph: Quad_Graph
  ): RdfTripleType {
    if (graph.termType === 'NamedNode') {
      return { 'graph': graph, 'object': object, 'predicate': predicate, 'subject': subject };
    }
    return { 'object': object, 'predicate': predicate, 'subject': subject };
  }
}

/**
 * Secondary Map-based index over a graph's triples. Purely additive to the
 * n3.Store — never the source of truth, only an accelerant for `getTriples`'s
 * three hot pattern shapes: subject-only (optionally + predicate), predicate-only,
 * and predicate+object.
 */
class TripleIndex {

  readonly #bySubject = new Map<string, Map<string, RdfTripleType[]>>();
  readonly #byPredicate = new Map<string, Map<string, RdfTripleType[]>>();
  readonly #byPredicateObject = new Map<string, Map<string, RdfTripleType[]>>();

  add(graphKey: string, triple: RdfTripleType): void {
    TripleIndex.#push(this.#bySubject, graphKey, triple.subject.value, triple);
    TripleIndex.#push(this.#byPredicate, graphKey, triple.predicate.value, triple);
    TripleIndex.#push(this.#byPredicateObject, graphKey, predicateObjectKey(triple.predicate.value, triple.object.value), triple);
  }

  remove(graphKey: string, triple: RdfTripleType): void {
    TripleIndex.#pull(this.#bySubject, graphKey, triple.subject.value, triple);
    TripleIndex.#pull(this.#byPredicate, graphKey, triple.predicate.value, triple);
    TripleIndex.#pull(this.#byPredicateObject, graphKey, predicateObjectKey(triple.predicate.value, triple.object.value), triple);
  }

  /** Drops every index bucket for a graph in one shot (`deleteGraph`). */
  clearGraph(graphKey: string): void {
    this.#bySubject.delete(graphKey);
    this.#byPredicate.delete(graphKey);
    this.#byPredicateObject.delete(graphKey);
  }

  clearAll(): void {
    this.#bySubject.clear();
    this.#byPredicate.clear();
    this.#byPredicateObject.clear();
  }

  bySubject(graphKey: string, subjectValue: string): readonly RdfTripleType[] | undefined {
    const result = this.#bySubject.get(graphKey)?.get(subjectValue);
    return result;
  }

  byPredicate(graphKey: string, predicateValue: string): readonly RdfTripleType[] | undefined {
    const result = this.#byPredicate.get(graphKey)?.get(predicateValue);
    return result;
  }

  byPredicateObject(graphKey: string, predicateValue: string, objectValue: string): readonly RdfTripleType[] | undefined {
    const result = this.#byPredicateObject.get(graphKey)?.get(predicateObjectKey(predicateValue, objectValue));
    return result;
  }

  static #push(
    index: Map<string, Map<string, RdfTripleType[]>>,
    graphKey: string,
    key: string,
    triple: RdfTripleType
  ): void {
    let byKey = index.get(graphKey);
    if (byKey === undefined) {
      byKey = new Map();
      index.set(graphKey, byKey);
    }
    let bucket = byKey.get(key);
    if (bucket === undefined) {
      bucket = [];
      byKey.set(key, bucket);
    }
    bucket.push(triple);
  }

  static #pull(
    index: Map<string, Map<string, RdfTripleType[]>>,
    graphKey: string,
    key: string,
    triple: RdfTripleType
  ): void {
    const bucket = index.get(graphKey)?.get(key);
    if (bucket === undefined) { return; }
    const idx = bucket.findIndex((t) => {
      return t.subject.value === triple.subject.value
        && t.predicate.value === triple.predicate.value
        && t.object.value === triple.object.value;
    });
    if (idx !== -1) { bucket.splice(idx, 1); }
  }

}

export class N3StoreAdapter implements GraphStoreAdapterInterface {
  // Expose the raw N3 Store for @comunica/query-sparql-rdfjs when used directly.
  public get rawStore(): Store {
    return this.store;
  }

  private connected: boolean;
  private readonly index: TripleIndex;
  private readonly log: Logger;

  private readonly store: Store;

  public constructor(log: Logger = Logger.create()) {
    this.store = new Store();
    this.index = new TripleIndex();
    this.log = log;
    // An in-memory store is ready to serve the moment it is constructed.
    this.connected = true;
  }

  private static termToBinding(
    term: { readonly 'datatype'?: { readonly 'value': string }, readonly 'language'?: string, readonly 'termType': string, readonly 'value': string }
  ): BindingValueType {
    if (term.termType === 'NamedNode') {
      return { 'type': 'uri', 'value': term.value };
    }
    if (term.termType === 'BlankNode') {
      return { 'type': 'bnode', 'value': term.value };
    }
    const lang = term.language;
    const datatypeUri = term.datatype?.value;
    if (lang !== undefined && lang !== '') {
      return { 'language': lang, 'type': 'literal', 'value': term.value };
    }
    if (datatypeUri !== undefined) {
      return { 'datatype': datatypeUri, 'type': 'literal', 'value': term.value };
    }
    return { 'type': 'literal', 'value': term.value };
  }

  public addQuads(quads: readonly Quad[]): void {
    this.store.addQuads([...quads]);
    for (const quad of quads) {
      this.index.add(quad.graph.value, IndexedTriple.to(quad.subject, quad.predicate, quad.object, quad.graph));
    }
  }

  public replaceQuads(quads: readonly Quad[]): void {
    const existing = this.store.getQuads(null, null, null, null);
    if (existing.length > 0) {
      this.store.removeQuads(existing);
    }
    this.index.clearAll();
    this.addQuads(quads);
  }

  public async addTriples(
    triples: readonly RdfTripleType[],
    options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    const graph = options?.graph !== undefined
      ? DataFactory.namedNode(options.graph)
      : DataFactory.defaultGraph();

    this.store.addQuads(
      triples.map((triple) => {
        const effectiveGraph = triple.graph ?? graph;
        this.index.add(effectiveGraph.value, IndexedTriple.to(triple.subject, triple.predicate, triple.object, effectiveGraph));
        const quad = DataFactory.quad(triple.subject, triple.predicate, triple.object, effectiveGraph);
        return quad;
      })
    );
    return { 'data': null, 'error': null, 'operationCount': triples.length, 'success': true };
  }

  public async connect(): Promise<OperationResultType> {
    this.connected = true;
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': true };
  }

  public deleteGraph(graphUri: string): void {
    const graphNode = DataFactory.namedNode(graphUri);
    const quads = this.store.getQuads(null, null, null, graphNode);
    this.store.removeQuads(quads);
    this.index.clearGraph(graphNode.value);
  }

  public async disconnect(): Promise<OperationResultType> {
    this.connected = false;
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': true };
  }

  public async getTriples(
    pattern: QuadPatternType,
    _options?: QueryOptionsType
  ): Promise<QueryResultType<readonly RdfTripleType[]>> {
    await Promise.resolve();

    // Fast paths: only ever used when a graph is explicitly constrained —
    // every real caller (GraphQuery) always passes one. Anything else
    // (no graph, object-only, full S+P+O, etc.) falls through to the store.
    if (pattern.graph !== undefined && pattern.graph !== null) {
      const graphKey = pattern.graph.value;
      const { object, predicate, subject } = pattern;

      if (subject !== undefined && object === undefined) {
        const bucket = this.index.bySubject(graphKey, subject.value) ?? EMPTY_TRIPLES;
        const triples = predicate !== undefined
          ? bucket.filter((t) => {return t.predicate.value === predicate.value;})
          : bucket.slice();
        return { 'data': triples, 'error': null, 'operationCount': 0, 'resultCount': triples.length, 'success': true };
      }
      if (predicate !== undefined && object !== undefined && subject === undefined) {
        const triples = (this.index.byPredicateObject(graphKey, predicate.value, object.value) ?? EMPTY_TRIPLES).slice();
        return { 'data': triples, 'error': null, 'operationCount': 0, 'resultCount': triples.length, 'success': true };
      }
      if (predicate !== undefined && subject === undefined && object === undefined) {
        const triples = (this.index.byPredicate(graphKey, predicate.value) ?? EMPTY_TRIPLES).slice();
        return { 'data': triples, 'error': null, 'operationCount': 0, 'resultCount': triples.length, 'success': true };
      }
    }

    const quads = this.store.getQuads(
      pattern.subject ?? null,
      pattern.predicate ?? null,
      pattern.object ?? null,
      pattern.graph ?? null
    );
    const triples: RdfTripleType[] = quads.map((quad) => {
      const graphNode = quad.graph.termType === 'NamedNode' ? quad.graph : undefined;
      if (graphNode !== undefined) {
        return { 'graph': graphNode, 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
      }
      return { 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
    });
    return { 'data': triples, 'error': null, 'operationCount': 0, 'resultCount': triples.length, 'success': true };
  }

  public async healthCheck(): Promise<OperationResultType> {
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': this.connected };
  }

  public async loadNQuads(
    payload: string,
    _options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    try {
      const parser = new Parser({ 'format': 'N-Quads' });
      const quads = parser.parse(payload);
      this.store.addQuads(quads);
      for (const quad of quads) {
        this.index.add(quad.graph.value, IndexedTriple.to(quad.subject, quad.predicate, quad.object, quad.graph));
      }
      return { 'data': null, 'error': null, 'operationCount': quads.length, 'success': true };
    }
    catch (err: unknown) {
      if (
        BaseError.toMessage(err).includes(RDF_STAR_SUBJECT_ERROR)
        && payload.includes(RDF_STAR_QUAD_TOKEN)
      ) {
        try {
          const quads = WriterNQuadsWithRdfStar.parse(payload);
          this.store.addQuads(quads);
          for (const quad of quads) {
            this.index.add(quad.graph.value, IndexedTriple.to(quad.subject, quad.predicate, quad.object, quad.graph));
          }
          return { 'data': null, 'error': null, 'operationCount': quads.length, 'success': true };
        }
        catch (fallbackErr: unknown) {
          const normalizedFallbackError = fallbackErr instanceof GraphError
            ? fallbackErr
            : GraphError.create(
              `N3StoreAdapter loadNQuads RDF-star recovery failed: ${BaseError.toMessage(fallbackErr)}`,
              fallbackErr instanceof Error ? { 'cause': fallbackErr } : undefined
            );
          this.log.error(
            LogFault.create()
              .component('N3StoreAdapter')
              .operation('loadNQuads')
              .status('failed')
              .name(normalizedFallbackError.name)
              .message('N3StoreAdapter loadNQuads RDF-star recovery exception')
              .context({ 'error': normalizedFallbackError.message })
              .build()
          );
          return { 'data': null, 'error': normalizedFallbackError, 'operationCount': 0, 'success': false };
        }
      }
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter loadNQuads failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('loadNQuads')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter loadNQuads exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': null, 'error': normalizedError, 'operationCount': 0, 'success': false };
    }
  }

  // Load a Turtle string directly into the store (dev/test without a full HTTP adapter).
  public parseTurtle(turtle: string, graphUri?: string): ModificationResultType {
    try {
      const parser = new Parser({ 'baseIRI': graphUri, 'format': 'Turtle*' });
      const quads = parser.parse(turtle);
      const graph = graphUri !== undefined ? DataFactory.namedNode(graphUri) : undefined;
      if (graph !== undefined) {
        const mappedQuads = quads.map((quad) => {
          const mappedQuad = DataFactory.quad(quad.subject, quad.predicate, quad.object, graph);
          return mappedQuad;
        });
        this.store.addQuads(mappedQuads);
        for (const quad of mappedQuads) {
          this.index.add(graph.value, IndexedTriple.to(quad.subject, quad.predicate, quad.object, graph));
        }
      }
      else {
        this.store.addQuads(quads);
        for (const quad of quads) {
          this.index.add(quad.graph.value, IndexedTriple.to(quad.subject, quad.predicate, quad.object, quad.graph));
        }
      }
      return { 'data': null, 'error': null, 'operationCount': quads.length, 'success': true };
    }
    catch (err: unknown) {
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter parseTurtle failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('parseTurtle')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter parseTurtle exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': null, 'error': normalizedError, 'operationCount': 0, 'success': false };
    }
  }

  public async removeTriples(
    triples: readonly RdfTripleType[],
    options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    await Promise.resolve();
    const graph = options?.graph !== undefined
      ? DataFactory.namedNode(options.graph)
      : DataFactory.defaultGraph();

    this.store.removeQuads(
      triples.map((triple) => {
        const effectiveGraph = triple.graph ?? graph;
        this.index.remove(effectiveGraph.value, IndexedTriple.to(triple.subject, triple.predicate, triple.object, effectiveGraph));
        const quad = DataFactory.quad(triple.subject, triple.predicate, triple.object, effectiveGraph);
        return quad;
      })
    );
    return { 'data': null, 'error': null, 'operationCount': triples.length, 'success': true };
  }

  public async sparqlAsk(
    query: string,
    _options?: QueryOptionsType
  ): Promise<QueryResultType<boolean>> {
    try {
      const result = await engine.queryBoolean(query, { 'sources': [this.store] });
      return { 'data': result, 'error': null, 'operationCount': 0, 'resultCount': 1, 'success': true };
    }
    catch (err: unknown) {
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter sparqlAsk failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('sparqlAsk')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter sparqlAsk exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': false, 'error': normalizedError, 'operationCount': 0, 'resultCount': 0, 'success': false };
    }
  }

  public async sparqlConstruct(
    query: string,
    _options?: QueryOptionsType
  ): Promise<QueryResultType<readonly RdfTripleType[]>> {
    try {
      const quadsStream = await engine.queryQuads(query, { 'sources': [this.store] });
      const quads = await quadsStream.toArray();
      const triples: RdfTripleType[] = quads.map((quad) => {
        if (quad.graph.termType === 'NamedNode') {
          return { 'graph': quad.graph, 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
        }
        return { 'object': quad.object, 'predicate': quad.predicate, 'subject': quad.subject };
      });
      return { 'data': triples, 'error': null, 'operationCount': 0, 'resultCount': triples.length, 'success': true };
    }
    catch (err: unknown) {
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter sparqlConstruct failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('sparqlConstruct')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter sparqlConstruct exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': null, 'error': normalizedError, 'operationCount': 0, 'resultCount': 0, 'success': false };
    }
  }

  public async sparqlDescribe(
    query: string,
    options?: QueryOptionsType
  ): Promise<QueryResultType<readonly RdfTripleType[]>> {
    // DESCRIBE is a superset of CONSTRUCT for our purposes — delegate via Comunica queryQuads.
    const result = await this.sparqlConstruct(query, options);
    return result;
  }

  public async sparqlSelect(
    query: string,
    _options?: QueryOptionsType
  ): Promise<QueryResultType<readonly SparqlBindingType[]>> {
    try {
      const bindingsStream = await engine.queryBindings(query, { 'sources': [this.store] });
      const bindingsArray = await bindingsStream.toArray();
      const results: SparqlBindingType[] = bindingsArray.map((binding) => {
        const bindings: Record<string, BindingValueType> = {};
        for (const key of binding.keys()) {
          const term = binding.get(key);
          if (term !== undefined) {
            bindings[key.value] = N3StoreAdapter.termToBinding(term);
          }
        }
        return { 'bindings': bindings };
      });
      return { 'data': results, 'error': null, 'operationCount': 0, 'resultCount': results.length, 'success': true };
    }
    catch (err: unknown) {
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter sparqlSelect failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('sparqlSelect')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter sparqlSelect exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': null, 'error': normalizedError, 'operationCount': 0, 'resultCount': 0, 'success': false };
    }
  }

  public async sparqlUpdate(
    update: string,
    _options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    try {
      await engine.queryVoid(update, { 'sources': [this.store] });
      return { 'data': null, 'error': null, 'operationCount': 1, 'success': true };
    }
    catch (err: unknown) {
      const normalizedError = err instanceof GraphError
        ? err
        : GraphError.create(
          `N3StoreAdapter sparqlUpdate failed: ${BaseError.toMessage(err)}`,
          err instanceof Error ? { 'cause': err } : undefined
        );
      this.log.error(
        LogFault.create()
          .component('N3StoreAdapter')
          .operation('sparqlUpdate')
          .status('failed')
          .name(normalizedError.name)
          .message('N3StoreAdapter sparqlUpdate exception')
          .context({ 'error': normalizedError.message })
          .build()
      );
      return { 'data': null, 'error': normalizedError, 'operationCount': 0, 'success': false };
    }
  }
}
