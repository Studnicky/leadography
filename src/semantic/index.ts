/**
 * Semantic embedding and vector store module.
 *
 * @module
 */

export { EntityCandidateIndex } from './EntityCandidateIndex.js';
export { SemanticError } from './errors/SemanticError.js';
export { InMemoryVecStore } from './InMemoryVecStore.js';
export type { EmbeddedItemType } from './types/EmbeddedItemType.js';
export type { EntityCandidateIndexConfigType } from './types/EntityCandidateIndexConfigType.js';
export type { EntityCandidateType } from './types/EntityCandidateType.js';
export type { EntityRecordType } from './types/EntityRecordType.js';
export type { MetadataFilterType } from './types/MetadataFilterType.js';
export type { ScoredItemType } from './types/ScoredItemType.js';
export type { VectorStoreInterface } from './types/VectorStoreInterface.js';
