/**
 * Taboola Backstage adapter — spend_fact record type.
 *
 * Structural detection schema uses snake_case columns unique to Taboola
 * campaign-summary JSON exports ('campaign', 'cpa_conversions', 'spent').
 * Field map follows the SIGIL pattern (REQ-ONT-3). Decode edge-guard parses
 * Taboola's SQL datetime format ('YYYY-MM-DD HH:MM:SS.0'); rejects rows where
 * spend or date are unsalvageable (REQ-NORM-2).
 *
 * Wave 2 additions: country, region, and platform (device) dimensional fields
 * are decoded from the breakdown-enriched generator output and forwarded to the
 * canonical record. The platform column maps to device (Taboola's API names the
 * device dimension "platform").
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

export namespace Taboola {

  const field = CanonicalFieldParser.scalarNormalizers;

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['campaign',        LeadographyIris.campaignIdPred],
    ['campaign_name',   LeadographyIris.campaignNamePred],
    ['clicks',          LeadographyIris.clicksPred],
    ['country',         LeadographyIris.countryPred],
    ['cpa_conversions', LeadographyIris.reportedConversionsPred],
    ['currency',        LeadographyIris.currencyPred],
    ['date',            LeadographyIris.occurredAtPred],
    ['impressions',     LeadographyIris.impressionsPred],
    ['platform',        LeadographyIris.devicePred],
    ['region',          LeadographyIris.regionPred],
    ['site',            LeadographyIris.placementPred],
    ['site_name',       LeadographyIris.publisherPred],
    ['spent',           LeadographyIris.spendPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.sqlDateTime(row['date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'date missing or unparseable' };
      }
      const spend = field.number(row['spent']);
      if (spend === null) {
        return { 'ok': false, 'reason': 'spent missing or unparseable' };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          'accountId': null,
          'adId': null,
          'adName': null,
          'adsetId': null,
          'adsetName': null,
          'campaignId': field.nullableString(row['campaign']),
          'campaignName': field.nullableString(row['campaign_name']),
          'city': null,
          'clickId': null,
          'clicks': field.number(row['clicks']),
          'country': field.nullableString(row['country']),
          'currency': field.isoCurrency(row['currency']),
          'device': field.nullableString(row['platform']),
          'fbclid': null,
          'gclid': null,
          'impressions': field.number(row['impressions']),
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
          'placement': field.nullableString(row['site']),
          'platform': 'taboola',
          'postalCode': null,
          'publisher': field.nullableString(row['site_name']),
          'recordType': 'spend_fact',
          'region': field.nullableString(row['region']),
          'reportedConversions': field.number(row['cpa_conversions']),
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
      'required': ['campaign', 'cpa_conversions', 'spent'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;
      return {
        'campaign':        String(record['campaignId'] ?? ''),
        'campaign_name':   String(record['campaignName'] ?? ''),
        'clicks':          String(record['clicks'] ?? ''),
        'country':         String(record['country'] ?? ''),
        'cpa':             '',
        'cpa_conversions': String(record['reportedConversions'] ?? ''),
        'cpc':             '',
        'ctr':             '',
        'currency':        String(record['currency'] ?? ''),
        'date':            String(record['occurredAt'] ?? '').substring(0, 10),
        'impressions':     String(record['impressions'] ?? ''),
        'platform':        String(record['device'] ?? ''),
        'region':          String(record['region'] ?? ''),
        'site':            String(record['placement'] ?? ''),
        'site_name':       String(record['publisher'] ?? ''),
        'spent':           String(record['spend'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'taboola',
    'recordTypes': ['spend_fact']
  };

}
