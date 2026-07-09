/**
 * AdapterDecoders — shared decode edge-guard templates.
 *
 * Several vendor adapters decode into the same canonical record shape via
 * an identical guard-clause skeleton (required timestamp → required amount
 * → optional secondary timestamp → build the record), differing only in
 * which vendor row keys, timestamp normalizer, and field mapping they use.
 * `postbackFact` serves the postback_fact shape (payout-gated); `spendFact`
 * serves the spend_fact shape (spend-gated). Each returns a `decode`
 * function built from the caller's config; `buildValue` fills in every
 * remaining canonical column.
 *
 * @module
 */

import type { DecodeOutcome } from '../types/DecodeOutcome.js';
import type { PostbackFactDecodeConfig } from '../types/PostbackFactDecodeConfig.js';
import type { SpendFactDecodeConfig } from '../types/SpendFactDecodeConfig.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';

export class AdapterDecoders {
  static postbackFact(
    config: PostbackFactDecodeConfig.Type
  ): (input: { 'row': Record<string, string | undefined> }) => DecodeOutcome.Type {
    return (input) => {
      const row = input.row;
      const occurredAt = config.occurredAtNormalizer(row[config.occurredAtField]);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': config.occurredAtReason };
      }
      const payout = CanonicalFieldParser.scalarNormalizers.amount(row[config.payoutField]);
      if (payout === null) {
        return { 'ok': false, 'reason': config.payoutReason };
      }
      const approvedAt = config.occurredAtNormalizer(row[config.approvedAtField]);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': config.buildValue(row, { 'approvedAt': approvedAt, 'occurredAt': occurredAt, 'payout': payout })
      };
    };
  }

  static spendFact(
    config: SpendFactDecodeConfig.Type
  ): (input: { 'row': Record<string, string | undefined> }) => DecodeOutcome.Type {
    return (input) => {
      const row = input.row;
      const occurredAt = config.occurredAtNormalizer(row[config.occurredAtField]);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': config.occurredAtReason };
      }
      const spend = CanonicalFieldParser.scalarNormalizers.number(row[config.spendField]);
      if (spend === null) {
        return { 'ok': false, 'reason': config.spendReason };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': config.buildValue(row, { 'occurredAt': occurredAt, 'spend': spend })
      };
    };
  }
}
