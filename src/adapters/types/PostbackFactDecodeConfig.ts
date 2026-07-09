/**
 * PostbackFactDecodeConfig — parameters for `AdapterDecoders.postbackFact`.
 *
 * Captures the vendor row keys and timestamp normalizer needed to decode a
 * row into the shared `postback_fact` edge-guard shape: a required
 * occurred-at timestamp, a required non-negative payout amount, and an
 * optional approved-at timestamp. `buildValue` supplies the platform-specific
 * field mapping for the remaining canonical columns.
 *
 * @module
 */

export namespace PostbackFactDecodeConfig {

  export type Type = {
    'approvedAtField': string;
    'buildValue': (
      row: Record<string, string | undefined>,
      parsed: { 'approvedAt': string | null; 'occurredAt': string; 'payout': number }
    ) => Record<string, unknown>;
    'occurredAtField': string;
    'occurredAtNormalizer': (raw: unknown) => string | null;
    'occurredAtReason': string;
    'payoutField': string;
    'payoutReason': string;
  };

}
