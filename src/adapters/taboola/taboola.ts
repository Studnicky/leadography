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
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterDecoders } from '../shared/AdapterDecoders.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';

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

  const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
    { 'column': 'campaign', 'field': 'campaignId' },
    { 'column': 'campaign_name', 'field': 'campaignName' },
    { 'column': 'clicks', 'field': 'clicks' },
    { 'column': 'country', 'field': 'country' },
    { 'column': 'cpa', 'literal': '' },
    { 'column': 'cpa_conversions', 'field': 'reportedConversions' },
    { 'column': 'cpc', 'literal': '' },
    { 'column': 'ctr', 'literal': '' },
    { 'column': 'currency', 'field': 'currency' },
    { 'column': 'date', 'field': 'occurredAt', 'transform': 'dateOnly' },
    { 'column': 'impressions', 'field': 'impressions' },
    { 'column': 'platform', 'field': 'device' },
    { 'column': 'region', 'field': 'region' },
    { 'column': 'site', 'field': 'placement' },
    { 'column': 'site_name', 'field': 'publisher' },
    { 'column': 'spent', 'field': 'spend' }
  ];

  export const adapter: AdapterModule.Type = {
    'decode': AdapterDecoders.spendFact({
      'buildValue': (row, parsed) => {
        return {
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
          'occurredAt': parsed.occurredAt,
          'occurredAtUtc': parsed.occurredAt,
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
          'spend': parsed.spend,
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        };
      },
      'occurredAtField': 'date',
      'occurredAtNormalizer': CanonicalFieldParser.timestampNormalizers.sqlDateTime,
      'occurredAtReason': 'date missing or unparseable',
      'spendField': 'spent',
      'spendReason': 'spent missing or unparseable'
    }),
    'detectionSchema': {
      'required': ['campaign', 'cpa_conversions', 'spent'],
      'type': 'object'
    },
    'encode': AdapterEncoders.fields(ENCODE_SPECS),
    'fieldMap': FIELD_MAP,
    'id': 'taboola',
    'recordTypes': ['spend_fact']
  };

}
