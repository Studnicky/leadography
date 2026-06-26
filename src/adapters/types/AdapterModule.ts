/**
 * AdapterModule — the contract every per-vendor ingest adapter satisfies.
 *
 * Each platform under `src/adapters/<platform>/` exposes one of these: a
 * structural detection schema for the coin-sort `detect-model` stage
 * (REQ-ONT-3), a field-map from raw vendor column names to canonical predicate
 * IRIs (SIGIL pattern), and a decode/encode codec that edge-guards raw vendor
 * rows into and out of canonical space (REQ-NORM-1/2/4).
 *
 * Adapters are deterministic and pure: no network, no `node:fs`, no
 * pipeline imports. Validation against the json-tology entity schema happens
 * downstream of `decode`; `decode` performs explicit coercion and rejects
 * what it cannot safely coerce.
 *
 * @module
 */

import type { DecodeOutcome } from './DecodeOutcome.js';

export namespace AdapterModule {

  export type Type = {
    'decode': (input: { 'row': Record<string, string | undefined> }) => DecodeOutcome.Type;
    'detectionSchema': Record<string, unknown>;
    'encode': (input: { 'record': Record<string, unknown> }) => Record<string, string>;
    'fieldMap': ReadonlyMap<string, string>;
    'id': string;
    'recordKinds': string[];
  };

}
