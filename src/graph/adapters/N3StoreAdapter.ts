/**
 * In-process N3 graph store adapter.
 *
 * Backs the hot tier of the TieredGraphStore with an in-memory n3.Store,
 * executing SPARQL via @comunica/query-sparql-rdfjs. All operations are
 * synchronous on the data plane; SPARQL execution is async via Comunica.
 *
 * @module
 */

import type { Quad } from '@rdfjs/types';

import { QueryEngine } from '@comunica/query-sparql-rdfjs';
import { BaseError } from '@studnicky/errors';
import { LogFault, Logger } from '@studnicky/logger';
import { DataFactory, Parser, Store } from 'n3';

import type {
  GraphStoreAdapterInterface,
  QueryOptionsType
} from '../types/GraphStoreAdapterInterface.js';
import type { ModificationResultType, OperationResultType, QueryResultType } from '../types/OperationResultType.js';
import type { QuadPatternType, RdfTripleType } from '../types/RdfTripleType.js';
import type { BindingValueType, SparqlBindingType } from '../types/SparqlBindingType.js';

import { GraphError } from '../errors/GraphError.js';

const engine = new QueryEngine();

export class N3StoreAdapter implements GraphStoreAdapterInterface {
  // Expose the raw N3 Store for @comunica/query-sparql-rdfjs when used directly.
  public get rawStore(): Store {
    return this.store;
  }

  private connected: boolean;
  private readonly log: Logger;

  private readonly store: Store;

  public constructor(log: Logger = Logger.create()) {
    this.store = new Store();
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
  }

  public async addTriples(
    triples: readonly RdfTripleType[],
    options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    await Promise.resolve();
    const graph = options?.graph !== undefined
      ? DataFactory.namedNode(options.graph)
      : DataFactory.defaultGraph();

    this.store.addQuads(
      triples.map((triple) => {
        const quad = DataFactory.quad(triple.subject, triple.predicate, triple.object, triple.graph ?? graph);
        return quad;
      })
    );
    return { 'data': null, 'error': null, 'operationCount': triples.length, 'success': true };
  }

  public async connect(): Promise<OperationResultType> {
    await Promise.resolve();
    this.connected = true;
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': true };
  }

  public deleteGraph(graphUri: string): void {
    const quads = this.store.getQuads(null, null, null, DataFactory.namedNode(graphUri));
    this.store.removeQuads(quads);
  }

  public async disconnect(): Promise<OperationResultType> {
    await Promise.resolve();
    this.connected = false;
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': true };
  }

  public async getTriples(
    pattern: QuadPatternType,
    _options?: QueryOptionsType
  ): Promise<QueryResultType<readonly RdfTripleType[]>> {
    await Promise.resolve();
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
    await Promise.resolve();
    return { 'data': null, 'error': null, 'operationCount': 0, 'success': this.connected };
  }

  public async loadNQuads(
    payload: string,
    _options?: QueryOptionsType
  ): Promise<ModificationResultType> {
    await Promise.resolve();
    try {
      const parser = new Parser({ 'format': 'N-Quads' });
      const quads = parser.parse(payload);
      this.store.addQuads(quads);
      return { 'data': null, 'error': null, 'operationCount': quads.length, 'success': true };
    }
    catch (err: unknown) {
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
        this.store.addQuads(
          quads.map((quad) => {
            const mappedQuad = DataFactory.quad(quad.subject, quad.predicate, quad.object, graph);
            return mappedQuad;
          })
        );
      }
      else {
        this.store.addQuads(quads);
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
        const quad = DataFactory.quad(triple.subject, triple.predicate, triple.object, triple.graph ?? graph);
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
