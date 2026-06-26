/**
 * Graph store module — in-process N3 store (one-tier browser/test path).
 *
 * @module
 */

export { N3StoreAdapter } from './adapters/N3StoreAdapter.js';
export { GraphError } from './errors/GraphError.js';
export { GraphMutex } from './GraphMutex.js';
export { SparqlResultsCodec } from './SparqlResultsCodec.js';
export { TieredGraphStore } from './TieredGraphStore.js';
export type { GraphStoreAdapterInterface, QueryOptionsType } from './types/GraphStoreAdapterInterface.js';
export type { ModificationResultType, OperationMetadataType, OperationResultType, QueryResultType } from './types/OperationResultType.js';
export type { QuadPatternType, RdfTripleType } from './types/RdfTripleType.js';
export type { BindingValueType, SparqlBindingType } from './types/SparqlBindingType.js';
export type { SparqlBindingEntryType, SparqlResultsJsonType } from './types/SparqlResultsJsonType.js';
