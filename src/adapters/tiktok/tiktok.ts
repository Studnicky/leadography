/**
 * TikTok Ads Manager adapter — spend_fact record type.
 *
 * Structural detection schema uses columns unique to TikTok Ads custom report
 * exports ('CTR (%)', 'Cost per conversion', 'CPM'). Field map follows the
 * SIGIL pattern (REQ-ONT-3). Decode edge-guard parses dates from iso_date and
 * us_slash formats; rejects rows where spend or date are unsalvageable
 * (REQ-NORM-2).
 *
 * Wave 2 additions: Country, Region, City, Device, Placement type columns
 * are mapped to canonical geo and device predicates. All five are OPTIONAL
 * (present or null) and do not gate row acceptance.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

export namespace Tiktok {

  const field = CanonicalFieldParser.scalarNormalizers;

  const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
    { 'header': 'Ad group ID', 'key': 'adsetId' },
    { 'header': 'Ad group name', 'key': 'adsetName' },
    { 'header': 'Ad ID', 'key': 'adId' },
    { 'header': 'Ad name', 'key': 'adName' },
    { 'header': 'Campaign ID', 'key': 'campaignId' },
    { 'header': 'Campaign name', 'key': 'campaignName' },
    { 'header': 'City', 'key': 'city' },
    { 'header': 'Clicks', 'key': 'clicks' },
    { 'header': 'Conversions', 'key': 'reportedConversions' },
    { 'header': 'Cost', 'key': 'spend' },
    { 'header': 'Cost per conversion' },
    { 'header': 'Country', 'key': 'country' },
    { 'header': 'CPM' },
    { 'header': 'CTR (%)' },
    { 'header': 'Date', 'key': 'occurredAt', 'transform': (raw) => String(raw ?? '').substring(0, 10) },
    { 'header': 'Device', 'key': 'device' },
    { 'header': 'Impressions', 'key': 'impressions' },
    { 'header': 'Placement type', 'key': 'placement' },
    { 'header': 'Region', 'key': 'region' }
  ];

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Ad group ID', LeadographyIris.adsetIdPred],
    ['Ad group name', LeadographyIris.adsetNamePred],
    ['Ad ID', LeadographyIris.adIdPred],
    ['Ad name', LeadographyIris.adNamePred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['Campaign name', LeadographyIris.campaignNamePred],
    ['City', LeadographyIris.cityPred],
    ['Clicks', LeadographyIris.clicksPred],
    ['Conversions', LeadographyIris.reportedConversionsPred],
    ['Cost', LeadographyIris.spendPred],
    ['Country', LeadographyIris.countryPred],
    ['Date', LeadographyIris.occurredAtPred],
    ['Device', LeadographyIris.devicePred],
    ['Impressions', LeadographyIris.impressionsPred],
    ['Placement type', LeadographyIris.placementPred],
    ['Region', LeadographyIris.regionPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.adDate(row['Date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Date missing or unparseable' };
      }
      const spend = field.number(row['Cost']);
      if (spend === null) {
        return { 'ok': false, 'reason': 'Cost missing or unparseable' };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          ...DecodeDefaults.SPEND_RECORD_NULL_DEFAULTS,
          'accountId': null,
          'adId': field.nullableString(row['Ad ID']),
          'adName': field.nullableString(row['Ad name']),
          'adsetId': field.nullableString(row['Ad group ID']),
          'adsetName': field.nullableString(row['Ad group name']),
          'campaignId': field.nullableString(row['Campaign ID']),
          'campaignName': field.nullableString(row['Campaign name']),
          'city': field.nullableString(row['City']),
          'clicks': field.number(row['Clicks']),
          'country': field.nullableString(row['Country']),
          'currency': null,
          'device': field.nullableString(row['Device']),
          'impressions': field.number(row['Impressions']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'placement': field.nullableString(row['Placement type']),
          'platform': 'tiktok',
          'publisher': null,
          'recordType': 'spend_fact',
          'region': field.nullableString(row['Region']),
          'reportedConversions': field.number(row['Conversions']),
          'spend': spend
        }
      };
    },
    'detectionSchema': {
      'required': ['Cost per conversion', 'CPM', 'CTR (%)'],
      'type': 'object'
    },
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'tiktok',
    'recordTypes': ['spend_fact']
  };

}
