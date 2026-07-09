/**
 * PersistenceSampleJsonCacheType — worker.ts's memoized serialized sample
 * JSON for durable snapshot writes, keyed by sample version.
 *
 * @module
 */

export type PersistenceSampleJsonCacheType = {
  'sampleJson': string;
  'sampleVersion': number;
};
