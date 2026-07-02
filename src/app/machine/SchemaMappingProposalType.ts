/**
 * SchemaMappingProposalType — a pending schema mapping proposal awaiting operator confirmation.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export type SchemaMappingProposalType = {
  'columns': Protocol.SchemaMappingColumnType[];
  'fileName': string;
  'fingerprintGuess': string | null;
  'inducedSchemaId': string;
  'uploadId': string;
};
