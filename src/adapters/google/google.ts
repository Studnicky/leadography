/**
 * Google Ads adapter — spend_fact record type.
 *
 * Structural detection schema uses columns unique to Google Ads UI CSV exports
 * ('Impr.', 'Avg. CPC', 'Conv. value'). Field map follows the SIGIL pattern
 * (REQ-ONT-3). Decode edge-guard rejects totals rows (blank Day column) and
 * rows where spend or date are unsalvageable (REQ-NORM-2).
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

export namespace Google {

  const field = CanonicalFieldParser.scalarNormalizers;

  // Reverse canonical device to Google-capitalized label
  const encodeDevice = (raw: unknown): string => {
    if (raw === 'mobile') {
      return 'Mobile';
    } else if (raw === 'desktop') {
      return 'Desktop';
    } else if (raw === 'tablet') {
      return 'Tablet';
    }
    return '';
  };

  const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
    { 'header': 'Ad group', 'key': 'adsetName' },
    { 'header': 'Ad group ID', 'key': 'adsetId' },
    { 'header': 'Avg. CPC' },
    { 'header': 'Campaign', 'key': 'campaignName' },
    { 'header': 'Campaign ID', 'key': 'campaignId' },
    { 'header': 'Campaign state' },
    { 'header': 'City', 'key': 'city' },
    { 'header': 'Clicks', 'key': 'clicks' },
    { 'header': 'Conv. rate' },
    { 'header': 'Conv. value', 'key': 'saleValue' },
    { 'header': 'Conversions', 'key': 'reportedConversions' },
    { 'header': 'Cost', 'key': 'spend' },
    { 'header': 'Country/Territory', 'key': 'country' },
    { 'header': 'CTR' },
    { 'header': 'Currency code', 'key': 'currency' },
    { 'header': 'Day', 'key': 'occurredAt', 'transform': (raw) => String(raw ?? '').substring(0, 10) },
    { 'header': 'Device', 'key': 'device', 'transform': encodeDevice },
    { 'header': 'Impr.', 'key': 'impressions' },
    { 'header': 'Metro area (DMA)' },
    { 'header': 'Placement', 'key': 'placement' },
    { 'header': 'Region', 'key': 'region' }
  ];

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Ad group', LeadographyIris.adsetNamePred],
    ['Ad group ID', LeadographyIris.adsetIdPred],
    ['Campaign', LeadographyIris.campaignNamePred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['City', LeadographyIris.cityPred],
    ['Clicks', LeadographyIris.clicksPred],
    ['Conv. value', LeadographyIris.saleValuePred],
    ['Conversions', LeadographyIris.reportedConversionsPred],
    ['Cost', LeadographyIris.spendPred],
    ['Country/Territory', LeadographyIris.countryPred],
    ['Currency code', LeadographyIris.currencyPred],
    ['Day', LeadographyIris.occurredAtPred],
    ['Device', LeadographyIris.devicePred],
    ['Impr.', LeadographyIris.impressionsPred],
    ['Placement', LeadographyIris.placementPred],
    ['Region', LeadographyIris.regionPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.isoDate(row['Day']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Day missing or unparseable' };
      }
      const spend = field.number(row['Cost']);
      if (spend === null) {
        return { 'ok': false, 'reason': 'Cost missing or unparseable' };
      }

      // Metro area (DMA) decoded but not mapped — no SpendEntity metro field;
      // city+region suffice for geo resolution.

      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          ...DecodeDefaults.SPEND_RECORD_NULL_DEFAULTS,
          'accountId': null,
          'adId': null,
          'adName': null,
          'adsetId': field.nullableString(row['Ad group ID']),
          'adsetName': field.nullableString(row['Ad group']),
          'campaignId': field.nullableString(row['Campaign ID']),
          'campaignName': field.nullableString(row['Campaign']),
          'city': field.nullableString(row['City']),
          'clicks': field.number(row['Clicks']),
          'country': field.nullableString(row['Country/Territory']),
          'currency': field.isoCurrency(row['Currency code']),
          'device': field.googleDevice(row['Device']),
          'impressions': field.number(row['Impr.']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'placement': field.nullableString(row['Placement']),
          'platform': 'google',
          'publisher': null,
          'recordType': 'spend_fact',
          'region': field.nullableString(row['Region']),
          'reportedConversions': field.number(row['Conversions']),
          'saleValue': field.number(row['Conv. value']),
          'spend': spend
        }
      };
    },
    'detectionSchema': {
      'required': ['Avg. CPC', 'Conv. value', 'Impr.'],
      'type': 'object'
    },
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'google',
    'recordTypes': ['spend_fact']
  };

}
