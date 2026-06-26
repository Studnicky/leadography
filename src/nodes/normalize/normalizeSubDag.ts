/**
 * normalizeSubDag — factory for the per-model `normalize-<model>` sub-DAG.
 *
 * Given a vendor model id and injected services, returns a pair of ready node
 * instances (`decodeEdgeGuard`, `projectQuads`) that form the core of the
 * per-model normalization sub-DAG. The orchestration layer (W4-A) wires these
 * into a Dagonizer embedded DAG with scatter routing from `detect-model`.
 *
 * Sub-DAG topology (wired at W4-A):
 *   decode-edge-guard  (ok → project-quads; rejected → captured reject)
 *   project-quads      (projected → enrich; rejected → captured reject)
 *
 * @module
 */

import type { DagServices } from '../../dags/services/DagServices.js';

import { DecodeEdgeGuardNode } from './DecodeEdgeGuardNode.js';
import { ProjectQuadsNode } from './ProjectQuadsNode.js';

export function normalizeSubDag(args: {
  'adapters': DagServices.AdaptersInterface;
  'iriMint': DagServices.IriMintInterface;
  'modelId': string;
}): {
  'decodeEdgeGuard': DecodeEdgeGuardNode;
  'modelId': string;
  'projectQuads': ProjectQuadsNode;
} {
  return {
    'decodeEdgeGuard': new DecodeEdgeGuardNode(args.adapters),
    'modelId': args.modelId,
    'projectQuads': new ProjectQuadsNode(args.iriMint)
  };
}
