/**
 * ResolveJoinKeysNode — normalise identity join keys onto the canonical record.
 *
 * The IdentityBlock fields (transactionId, clickId, gclid, subid, leadId,
 * fbclid, msclkid, offerId, ttclid, campaignId) are the cross-source identity
 * spine (REQ-ONT-5). This node trims whitespace and converts empty strings to
 * null so downstream owl:sameAs assertion and coin-sort matching are
 * deterministic.
 *
 * Each key that is present in the source row and survives normalisation is
 * recorded in `row.enrichment.provenance` as `provided` (the value came from
 * the source verbatim — normalisation is purely cosmetic).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { RowEnrichState } from './RowEnrichState.js';

// ── Output ports ─────────────────────────────────────────────────────────────

type Output = 'resolved' | 'skipped';

// ── Join key field names (IdentityBlock + SourceBlock) ───────────────────────

const JOIN_KEY_FIELDS = [
  'campaignId',
  'clickId',
  'fbclid',
  'gclid',
  'leadId',
  'msclkid',
  'offerId',
  'subid',
  'transactionId',
  'ttclid'
] as const;

type JoinKeyField = typeof JOIN_KEY_FIELDS[number];

// ── Private helpers ───────────────────────────────────────────────────────────

/** Normalise a raw join key value: trim, coerce empty string to null. */
function normaliseKey(v: unknown): string | null {
  if (typeof v !== 'string') {
    return null;
  }
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// ── Node ─────────────────────────────────────────────────────────────────────

export class ResolveJoinKeysNode extends ScalarNode<RowEnrichState, Output> {
  public readonly name = 'resolve-join-keys';
  public readonly outputs = ['resolved', 'skipped'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'resolved': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  protected override executeOne(
    state: RowEnrichState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord } = state.row;
    if (canonicalRecord === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const enrichment = state.row.enrichment ?? {
      'country': null,
      'geohash': null,
      'lat': null,
      'lng': null,
      'localHour': null,
      'provenance': {},
      'timezone': null,
      'utcOffset': null,
      'weekday': null
    };

    let anyResolved = false;

    for (const field of JOIN_KEY_FIELDS as readonly JoinKeyField[]) {
      const raw = canonicalRecord[field];
      const normalised = normaliseKey(raw);

      // Write normalised value back to the canonical record
      canonicalRecord[field] = normalised;

      if (normalised !== null) {
        enrichment.provenance[`joinKey.${field}`] = {
          'agent': 'resolve-join-keys',
          'provenanceType': 'provided'
        };
        anyResolved = true;
      }
    }

    state.row.enrichment = enrichment;

    return Promise.resolve(NodeOutputBuilder.of(anyResolved ? 'resolved' : 'skipped'));
  }
}
