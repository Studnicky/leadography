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

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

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

type RoutedItemType = ItemType<RowEnrichState>;

export class ResolveJoinKeysNode extends MonadicNode<RowEnrichState, Output> {
  public readonly name = 'resolve-join-keys';
  public readonly outputs = ['resolved', 'skipped'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'resolved': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  static #route(resolvedItems: readonly RoutedItemType[], skippedItems: readonly RoutedItemType[]): RoutedBatchType<Output, RowEnrichState> {
    const entries: Array<readonly [Output, Batch<RowEnrichState>]> = [];
    if (resolvedItems.length > 0) {
      entries.push(['resolved', DagonizerBatch.from(resolvedItems)]);
    }
    if (skippedItems.length > 0) {
      entries.push(['skipped', DagonizerBatch.from(skippedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<RowEnrichState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, RowEnrichState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const resolvedItems: RoutedItemType[] = [];
    const skippedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const { canonicalRecord } = state.row;
      if (canonicalRecord === null) {
        skippedItems.push(item);
        continue;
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
      if (anyResolved) {
        resolvedItems.push(item);
      } else {
        skippedItems.push(item);
      }
    }

    return ResolveJoinKeysNode.#route(resolvedItems, skippedItems);
  }
}
