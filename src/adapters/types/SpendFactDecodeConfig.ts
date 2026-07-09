/**
 * SpendFactDecodeConfig — parameters for `AdapterDecoders.spendFact`.
 *
 * Captures the vendor row keys and timestamp normalizer needed to decode a
 * row into the shared `spend_fact` edge-guard shape: a required occurred-at
 * timestamp and a required spend amount. `buildValue` supplies the
 * platform-specific field mapping for the remaining canonical columns.
 *
 * @module
 */

export namespace SpendFactDecodeConfig {

  export type Type = {
    'buildValue': (
      row: Record<string, string | undefined>,
      parsed: { 'occurredAt': string; 'spend': number }
    ) => Record<string, unknown>;
    'occurredAtField': string;
    'occurredAtNormalizer': (raw: unknown) => string | null;
    'occurredAtReason': string;
    'spendField': string;
    'spendReason': string;
  };

}
