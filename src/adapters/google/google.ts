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

export namespace Google {

  const field = CanonicalFieldParser.scalarNormalizers;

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
          'accountId': null,
          'adId': null,
          'adName': null,
          'adsetId': field.nullableString(row['Ad group ID']),
          'adsetName': field.nullableString(row['Ad group']),
          'campaignId': field.nullableString(row['Campaign ID']),
          'campaignName': field.nullableString(row['Campaign']),
          'city': field.nullableString(row['City']),
          'clickId': null,
          'clicks': field.number(row['Clicks']),
          'country': field.nullableString(row['Country/Territory']),
          'currency': field.isoCurrency(row['Currency code']),
          'device': field.googleDevice(row['Device']),
          'fbclid': null,
          'gclid': null,
          'impressions': field.number(row['Impr.']),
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
          'placement': field.nullableString(row['Placement']),
          'platform': 'google',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': field.nullableString(row['Region']),
          'reportedConversions': field.number(row['Conversions']),
          'saleValue': field.number(row['Conv. value']),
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
      'required': ['Avg. CPC', 'Conv. value', 'Impr.'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;

      // Reverse canonical device to Google-capitalized label
      const deviceRaw = record['device'];
      let deviceEncoded: string;
      if (deviceRaw === 'mobile') {
        deviceEncoded = 'Mobile';
      } else if (deviceRaw === 'desktop') {
        deviceEncoded = 'Desktop';
      } else if (deviceRaw === 'tablet') {
        deviceEncoded = 'Tablet';
      } else {
        deviceEncoded = '';
      }

      return {
        'Ad group': String(record['adsetName'] ?? ''),
        'Ad group ID': String(record['adsetId'] ?? ''),
        'Avg. CPC': '',
        'Campaign': String(record['campaignName'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign state': '',
        'City': String(record['city'] ?? ''),
        'Clicks': String(record['clicks'] ?? ''),
        'Conv. rate': '',
        'Conv. value': String(record['saleValue'] ?? ''),
        'Conversions': String(record['reportedConversions'] ?? ''),
        'Cost': String(record['spend'] ?? ''),
        'Country/Territory': String(record['country'] ?? ''),
        'CTR': '',
        'Currency code': String(record['currency'] ?? ''),
        'Day': String(record['occurredAt'] ?? '').substring(0, 10),
        'Device': deviceEncoded,
        'Impr.': String(record['impressions'] ?? ''),
        'Metro area (DMA)': '',
        'Placement': String(record['placement'] ?? ''),
        'Region': String(record['region'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'google',
    'recordTypes': ['spend_fact']
  };

}
