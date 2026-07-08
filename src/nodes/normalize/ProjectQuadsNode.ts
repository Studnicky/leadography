/**
 * ProjectQuadsNode — RDF quad projection for the `project-quads` stage
 * (REQ-NORM-3, REQ-ONT-6).
 *
 * Takes the canonical record on `state.canonicalRecord` (populated by
 * `decode-edge-guard`) and projects it to RDF quads via `JsonTology.toQuads`,
 * emitting into the `urn:leadography:graph:data` named graph.
 *
 * Deterministic IRI minting (REQ-ONT-6): a `SkolemizeFnType` mints the root
 * subject IRI at depth 0 by hashing only the schema's required-field values
 * via `DagServices.iriMint.forRecord`. Two structurally-identical records
 * (same required fields, any vendor) land on the same IRI.
 *
 * The `fallback` → `ambiguous/unknown` out-port is documented here for W4-A;
 * `rejected` routes bad-state rows to the inspectable reject capture without
 * ever dropping them (REQ-DAG-1).
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';
import { EntitySchemaByType } from '../../ontology/EntitySchemaByType.js';
import { RequiredKeysByType } from '../../ontology/RequiredKeysByType.js';

type Output = 'projected' | 'rejected';

const SCHEMA_BY_TYPE = EntitySchemaByType.map;

/** Precomputed required-key list per record type. */
const REQUIRED_KEYS_BY_TYPE = RequiredKeysByType.build(EntitySchemaByType.map);

/** Builds depth-0 IRI-for functions (SkolemizeFnType shape) per record type. */
class IriFor {

  static build(
    requiredKeys: readonly string[],
    recordType: string,
    iriMint: DagServices.IriMintInterface
  ): (ctx: { 'depth': number; 'path': string; 'value': unknown }) => string | undefined {
    return ({ depth, value }) => {
      if (depth !== 0) {
        return undefined;
      }
      if (typeof value !== 'object' || value === null) {
        return undefined;
      }
      const rec = value as Record<string, unknown>;
      const requiredFields: Record<string, unknown> = {};
      for (const key of requiredKeys) {
        requiredFields[key] = rec[key];
      }
      // Read source locators stamped by DecodeEdgeGuardNode so the IRI is
      // unique per source row, not just per required-field tuple.
      const sfid = typeof rec['sourceFileId'] === 'string' ? rec['sourceFileId'] : '';
      const srn = typeof rec['sourceRowNumber'] === 'number' ? rec['sourceRowNumber'] : 0;
      return iriMint.forRecord({
        'recordType': recordType,
        'requiredFields': requiredFields,
        'sourceLocator': { 'sourceFileId': sfid, 'sourceRowNumber': srn }
      });
    };
  }

}

// ── Node ──────────────────────────────────────────────────────────────────────

type RoutedItemType = ItemType<NormalizeFlowState>;

export class ProjectQuadsNode extends MonadicNode<NormalizeFlowState, Output> {

  override readonly name = 'project-quads';
  override readonly outputs: readonly Output[] = ['projected', 'rejected'];

  readonly #iriMint: DagServices.IriMintInterface;

  constructor(iriMint: DagServices.IriMintInterface) {
    super();
    this.#iriMint = iriMint;
  }

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'projected': { 'type': 'object' },
      'rejected': { 'type': 'object' }
    };
  }

  static #route(projectedItems: readonly RoutedItemType[], rejectedItems: readonly RoutedItemType[]): RoutedBatchType<Output, NormalizeFlowState> {
    const entries: Array<readonly [Output, Batch<NormalizeFlowState>]> = [];
    if (projectedItems.length > 0) {
      entries.push(['projected', DagonizerBatch.from(projectedItems)]);
    }
    if (rejectedItems.length > 0) {
      entries.push(['rejected', DagonizerBatch.from(rejectedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, NormalizeFlowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const projectedItems: RoutedItemType[] = [];
    const rejectedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const canonical = state.canonicalRecord;
      const decodeOutcome = state.decodeOutcome;

      if (canonical === null || decodeOutcome?.ok !== true) {
        rejectedItems.push(item);
        continue;
      }

      const { recordType } = decodeOutcome;
      const schema = SCHEMA_BY_TYPE.get(recordType);
      if (schema === undefined) {
        rejectedItems.push(item);
        continue;
      }

      const requiredKeys = REQUIRED_KEYS_BY_TYPE.get(recordType) ?? [];
      const iriFor = IriFor.build(requiredKeys, recordType, this.#iriMint);
      const recordIri = iriFor({ 'depth': 0, 'path': '', 'value': canonical });

      if (recordIri === undefined || recordIri === '') {
        const reject: RejectCapture.Type = {
          'detectedModel': state.detectedModel,
          'fileId': state.fileId,
          'rawRow': state.rawRow,
          'reason': `IRI minting returned falsy for recordType=${recordType}`,
          'rowIndex': state.rowIndex,
          'stage': 'reify',
          'timestamp': Date.now()
        };
        state.rejects.push(reject);
        rejectedItems.push(item);
        continue;
      }

      const quads = LeadographyRegistry.toQuads(schema, canonical, {
        'graphIri': LeadographyIris.dataGraph,
        'iriFor': iriFor
      });

      state.quads = quads;
      state.recordIri = recordIri;
      projectedItems.push(item);
    }

    return ProjectQuadsNode.#route(projectedItems, rejectedItems);
  }

}
