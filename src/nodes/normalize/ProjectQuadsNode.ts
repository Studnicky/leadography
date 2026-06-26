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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from './NormalizeFlowState.js';

import { CampaignEntity } from '../../entities/CampaignEntity.js';
import { ClickEntity } from '../../entities/ClickEntity.js';
import { LeadEntity } from '../../entities/LeadEntity.js';
import { PostbackEntity } from '../../entities/PostbackEntity.js';
import { QualityEntity } from '../../entities/QualityEntity.js';
import { SpendEntity } from '../../entities/SpendEntity.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../../ontology/LeadographyRegistry.js';

type Output = 'projected' | 'rejected';

// ── Module-private schema dispatch ────────────────────────────────────────────

type EntitySchema = Record<string, unknown> & { '$id': string };

const SCHEMA_BY_KIND: ReadonlyMap<string, EntitySchema> = new Map<string, EntitySchema>([
  ['campaign_fact', CampaignEntity.Schema],
  ['click_fact', ClickEntity.Schema],
  ['lead_fact', LeadEntity.Schema],
  ['postback_fact', PostbackEntity.Schema],
  ['quality_fact', QualityEntity.Schema],
  ['spend_fact', SpendEntity.Schema]
]);

/**
 * Collect all required field names from a schema's allOf blocks and top-level
 * required array. Handles both allOf-composed schemas (fact entities) and flat
 * schemas (campaign dimension).
 */
function collectRequiredKeys(schema: EntitySchema): string[] {
  const keys: string[] = [];
  const allOf = schema['allOf'];
  if (Array.isArray(allOf)) {
    for (const block of allOf) {
      if (typeof block === 'object' && block !== null) {
        const blockRequired = (block as Record<string, unknown>)['required'];
        if (Array.isArray(blockRequired)) {
          for (const k of blockRequired) {
            if (typeof k === 'string') {
              keys.push(k);
            }
          }
        }
      }
    }
  }
  const topRequired = schema['required'];
  if (Array.isArray(topRequired)) {
    for (const k of topRequired) {
      if (typeof k === 'string') {
        keys.push(k);
      }
    }
  }
  return keys;
}

/** Precomputed required-key list per record kind. */
const REQUIRED_KEYS_BY_KIND: ReadonlyMap<string, readonly string[]> = new Map(
  Array.from(SCHEMA_BY_KIND.entries()).map(([kind, schema]) => {
    return [kind, collectRequiredKeys(schema)] as const;
  })
);

/** Builds depth-0 IRI-for functions (SkolemizeFnType shape) per record kind. */
class IriFor {

  static build(
    requiredKeys: readonly string[],
    recordKind: string,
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
      return iriMint.forRecord({ 'kind': recordKind, 'requiredFields': requiredFields });
    };
  }

}

// ── Node ──────────────────────────────────────────────────────────────────────

export class ProjectQuadsNode extends ScalarNode<NormalizeFlowState, Output> {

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

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();
    const canonical = state.canonicalRecord;
    const decodeOutcome = state.decodeOutcome;

    if (canonical === null || decodeOutcome?.ok !== true) {
      return NodeOutputBuilder.of('rejected');
    }

    const { recordKind } = decodeOutcome;
    const schema = SCHEMA_BY_KIND.get(recordKind);

    if (schema === undefined) {
      return NodeOutputBuilder.of('rejected');
    }

    const requiredKeys = REQUIRED_KEYS_BY_KIND.get(recordKind) ?? [];
    const iriFor = IriFor.build(requiredKeys, recordKind, this.#iriMint);
    const recordIri = iriFor({ 'depth': 0, 'path': '', 'value': canonical });

    const quads = LeadographyRegistry.toQuads(schema, canonical, {
      'graphIri': LeadographyIris.dataGraph,
      'iriFor': iriFor
    });

    state.quads = quads;
    state.recordIri = recordIri ?? null;

    return NodeOutputBuilder.of('projected');
  }

}
