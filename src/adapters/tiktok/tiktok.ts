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
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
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
          'spend': spend,
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        }
      };
    },
    'detectionSchema': {
      'required': ['Cost per conversion', 'CPM', 'CTR (%)'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;
      return {
        'Ad group ID': String(record['adsetId'] ?? ''),
        'Ad group name': String(record['adsetName'] ?? ''),
        'Ad ID': String(record['adId'] ?? ''),
        'Ad name': String(record['adName'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign name': String(record['campaignName'] ?? ''),
        'City': String(record['city'] ?? ''),
        'Clicks': String(record['clicks'] ?? ''),
        'Conversions': String(record['reportedConversions'] ?? ''),
        'Cost': String(record['spend'] ?? ''),
        'Cost per conversion': '',
        'Country': String(record['country'] ?? ''),
        'CPM': '',
        'CTR (%)': '',
        'Date': String(record['occurredAt'] ?? '').substring(0, 10),
        'Device': String(record['device'] ?? ''),
        'Impressions': String(record['impressions'] ?? ''),
        'Placement type': String(record['placement'] ?? ''),
        'Region': String(record['region'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'tiktok',
    'recordTypes': ['spend_fact']
  };

}
