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
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterDecoders } from '../shared/AdapterDecoders.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';

export namespace Tiktok {

  const field = CanonicalFieldParser.scalarNormalizers;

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

  const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
    { 'column': 'Ad group ID', 'field': 'adsetId' },
    { 'column': 'Ad group name', 'field': 'adsetName' },
    { 'column': 'Ad ID', 'field': 'adId' },
    { 'column': 'Ad name', 'field': 'adName' },
    { 'column': 'Campaign ID', 'field': 'campaignId' },
    { 'column': 'Campaign name', 'field': 'campaignName' },
    { 'column': 'City', 'field': 'city' },
    { 'column': 'Clicks', 'field': 'clicks' },
    { 'column': 'Conversions', 'field': 'reportedConversions' },
    { 'column': 'Cost', 'field': 'spend' },
    { 'column': 'Cost per conversion', 'literal': '' },
    { 'column': 'Country', 'field': 'country' },
    { 'column': 'CPM', 'literal': '' },
    { 'column': 'CTR (%)', 'literal': '' },
    { 'column': 'Date', 'field': 'occurredAt', 'transform': 'dateOnly' },
    { 'column': 'Device', 'field': 'device' },
    { 'column': 'Impressions', 'field': 'impressions' },
    { 'column': 'Placement type', 'field': 'placement' },
    { 'column': 'Region', 'field': 'region' }
  ];

  export const adapter: AdapterModule.Type = {
    'decode': AdapterDecoders.spendFact({
      'buildValue': (row, parsed) => {
        return {
          'accountId': null,
          'adId': field.nullableString(row['Ad ID']),
          'adName': field.nullableString(row['Ad name']),
          'adsetId': field.nullableString(row['Ad group ID']),
          'adsetName': field.nullableString(row['Ad group name']),
          'campaignId': field.nullableString(row['Campaign ID']),
          'campaignName': field.nullableString(row['Campaign name']),
          'city': field.nullableString(row['City']),
          'clickId': null,
          'clicks': field.number(row['Clicks']),
          'country': field.nullableString(row['Country']),
          'currency': null,
          'device': field.nullableString(row['Device']),
          'fbclid': null,
          'gclid': null,
          'impressions': field.number(row['Impressions']),
          'landingPageUrl': null,
          'latitude': null,
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': null,
          'msclkid': null,
          'occurredAt': parsed.occurredAt,
          'occurredAtUtc': parsed.occurredAt,
          'offerId': null,
          'placement': field.nullableString(row['Placement type']),
          'platform': 'tiktok',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': field.nullableString(row['Region']),
          'reportedConversions': field.number(row['Conversions']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'spend': parsed.spend,
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        };
      },
      'occurredAtField': 'Date',
      'occurredAtNormalizer': CanonicalFieldParser.timestampNormalizers.adDate,
      'occurredAtReason': 'Date missing or unparseable',
      'spendField': 'Cost',
      'spendReason': 'Cost missing or unparseable'
    }),
    'detectionSchema': {
      'required': ['Cost per conversion', 'CPM', 'CTR (%)'],
      'type': 'object'
    },
    'encode': AdapterEncoders.fields(ENCODE_SPECS),
    'fieldMap': FIELD_MAP,
    'id': 'tiktok',
    'recordTypes': ['spend_fact']
  };

}
