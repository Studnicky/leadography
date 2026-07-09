/**
 * Meta Ads Manager adapter — spend_fact record type.
 *
 * Structural detection uses columns unique to Meta Ads Manager UI exports.
 * Field map follows the SIGIL pattern (REQ-ONT-3). Decode edge-guard parses
 * dates from iso_date and us_slash formats; rejects rows where spend or date
 * are unsalvageable (REQ-NORM-2).
 *
 * Wave 2 breakdown columns decoded:
 *   Country          → country
 *   Region           → region (preferred over DMA region)
 *   DMA region       → region fallback when Region is absent
 *   Placement        → placement
 *   Impression device → device
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';

export namespace Meta {

  const field = CanonicalFieldParser.scalarNormalizers;

  /**
   * Resolve region from the Region column, falling back to the DMA region
   * column when Region is absent. Both map to the same canonical predicate.
   */
  const regionFrom = (input: {
    readonly 'dmaRegion': string | undefined;
    readonly 'region': string | undefined;
  }): string | null => {
    return field.nullableString(input.region) ?? field.nullableString(input.dmaRegion);
  };

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Account name', LeadographyIris.accountIdPred],
    ['Ad ID', LeadographyIris.adIdPred],
    ['Ad name', LeadographyIris.adNamePred],
    ['Ad set ID', LeadographyIris.adsetIdPred],
    ['Ad set name', LeadographyIris.adsetNamePred],
    ['Amount spent (USD)', LeadographyIris.spendPred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['Campaign name', LeadographyIris.campaignNamePred],
    ['Country', LeadographyIris.countryPred],
    ['DMA region', LeadographyIris.regionPred],
    ['Impression device', LeadographyIris.devicePred],
    ['Impressions', LeadographyIris.impressionsPred],
    ['Link clicks', LeadographyIris.clicksPred],
    ['Placement', LeadographyIris.placementPred],
    ['Region', LeadographyIris.regionPred],
    ['Reporting ends', LeadographyIris.occurredAtPred],
    ['Reporting starts', LeadographyIris.occurredAtPred],
    ['Result indicator', LeadographyIris.eventNamePred],
    ['Results', LeadographyIris.reportedConversionsPred]
  ]);

  const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
    { 'column': 'Account name', 'field': 'accountId' },
    { 'column': 'Ad ID', 'field': 'adId' },
    { 'column': 'Ad name', 'field': 'adName' },
    { 'column': 'Ad set ID', 'field': 'adsetId' },
    { 'column': 'Ad set name', 'field': 'adsetName' },
    { 'column': 'Amount spent (USD)', 'field': 'spend' },
    { 'column': 'Campaign ID', 'field': 'campaignId' },
    { 'column': 'Campaign name', 'field': 'campaignName' },
    { 'column': 'Country', 'field': 'country' },
    { 'column': 'DMA region', 'literal': '' },
    { 'column': 'Impression device', 'field': 'device' },
    { 'column': 'Impressions', 'field': 'impressions' },
    { 'column': 'Link clicks', 'field': 'clicks' },
    { 'column': 'Placement', 'field': 'placement' },
    { 'column': 'Region', 'field': 'region' },
    { 'column': 'Reporting ends', 'field': 'occurredAt', 'transform': 'dateOnly' },
    { 'column': 'Reporting starts', 'field': 'occurredAt', 'transform': 'dateOnly' },
    { 'column': 'Result indicator', 'literal': '' },
    { 'column': 'Results', 'field': 'reportedConversions' }
  ];

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.adDate(row['Reporting starts']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Reporting starts missing or unparseable' };
      }
      const spend = field.number(row['Amount spent (USD)']);
      if (spend === null) {
        return { 'ok': false, 'reason': 'Amount spent (USD) missing or unparseable' };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          ...DecodeDefaults.SPEND_RECORD_NULL_DEFAULTS,
          'accountId': field.nullableString(row['Account name']),
          'adId': field.nullableString(row['Ad ID']),
          'adName': field.nullableString(row['Ad name']),
          'adsetId': field.nullableString(row['Ad set ID']),
          'adsetName': field.nullableString(row['Ad set name']),
          'campaignId': field.nullableString(row['Campaign ID']),
          'campaignName': field.nullableString(row['Campaign name']),
          'city': null,
          'clicks': field.number(row['Link clicks']),
          'country': field.nullableString(row['Country']),
          'currency': 'USD',
          'device': field.nullableString(row['Impression device']),
          'impressions': field.number(row['Impressions']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'placement': field.nullableString(row['Placement']),
          'platform': 'meta',
          'publisher': null,
          'recordType': 'spend_fact',
          'region': regionFrom({
            'dmaRegion': row['DMA region'],
            'region': row['Region']
          }),
          'reportedConversions': field.number(row['Results']),
          'spend': spend
        }
      };
    },
    'detectionSchema': {
      'required': ['Amount spent (USD)', 'Link clicks', 'Result indicator'],
      'type': 'object'
    },
    'encode': AdapterEncoders.fields(ENCODE_SPECS),
    'fieldMap': FIELD_MAP,
    'id': 'meta',
    'recordTypes': ['spend_fact']
  };

}
