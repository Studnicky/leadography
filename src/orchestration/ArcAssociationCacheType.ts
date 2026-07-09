/**
 * ArcAssociationCacheType — worker.ts's memoized campaign-association arcs
 * result, keyed by ingest generation and campaign version signature.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

export type ArcAssociationCacheType = {
  'campaignVersionKey': string;
  'generation': number;
  'result': Pick<Protocol.ArcAssociationsResultMsgType, 'associations' | 'summary'>;
};
