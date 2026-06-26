/**
 * Runtime contract for graph store adapters.
 *
 * @module
 */

import type { ModificationResultType, OperationResultType, QueryResultType } from './OperationResultType.js';
import type { QuadPatternType, RdfTripleType } from './RdfTripleType.js';
import type { SparqlBindingType } from './SparqlBindingType.js';

export interface GraphStoreAdapterInterface {
  addTriples(triples: readonly RdfTripleType[], options?: QueryOptionsType): Promise<ModificationResultType>
  connect(): Promise<OperationResultType>
  disconnect(): Promise<OperationResultType>
  getTriples(pattern: QuadPatternType, options?: QueryOptionsType): Promise<QueryResultType<readonly RdfTripleType[]>>
  healthCheck(): Promise<OperationResultType>
  loadNQuads(payload: string, options?: QueryOptionsType): Promise<ModificationResultType>
  removeTriples(triples: readonly RdfTripleType[], options?: QueryOptionsType): Promise<ModificationResultType>
  sparqlAsk(query: string, options?: QueryOptionsType): Promise<QueryResultType<boolean>>
  sparqlConstruct(query: string, options?: QueryOptionsType): Promise<QueryResultType<readonly RdfTripleType[]>>
  sparqlDescribe(query: string, options?: QueryOptionsType): Promise<QueryResultType<readonly RdfTripleType[]>>
  sparqlSelect(query: string, options?: QueryOptionsType): Promise<QueryResultType<readonly SparqlBindingType[]>>
  sparqlUpdate(update: string, options?: QueryOptionsType): Promise<ModificationResultType>
}

export type QueryOptionsType = {
  'graph'?: string
  'timeout'?: number
};
