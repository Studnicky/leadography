/**
 * Result shapes for graph store adapter operations.
 *
 * @module
 */

export type ModificationResultType = OperationResultType & {
  'affectedCount'?: number
  'affectedGraphs'?: string[]
};

export type OperationMetadataType = {
  'duration'?: number
  'retries'?: number
  'source'?: string
};

export type OperationResultType<T = void> = {
  'data': null | T
  'error': Error | null
  'metadata'?: OperationMetadataType
  'operationCount': number
  'success': boolean
};

export type QueryResultType<T> = OperationResultType<T> & {
  'resultCount': number
};
