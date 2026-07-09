/**
 * TUNE affiliate postback adapter.
 * Decodes TUNE (HasOffers) JSON export rows (postback_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterDecoders } from '../shared/AdapterDecoders.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';

// ── Field map ────────────────────────────────────────────────────────────────
// Natural sort order: 'Stat.aff_sub2' precedes 'Stat.aff_sub' in perfectionist natural sort.

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['Stat.advertiser_sub', LeadographyIris.campaignIdPred],
  ['Stat.aff_sub2', LeadographyIris.subidPred],
  ['Stat.aff_sub', LeadographyIris.clickIdPred],
  ['Stat.affiliate_id', LeadographyIris.affiliateIdPred],
  ['Stat.affiliate_info1', LeadographyIris.transactionIdPred],
  ['Stat.approved_at', LeadographyIris.approvedAtPred],
  ['Stat.city', LeadographyIris.cityPred],
  ['Stat.conversion_status', LeadographyIris.statusPred],
  ['Stat.country_code', LeadographyIris.countryPred],
  ['Stat.currency', LeadographyIris.currencyPred],
  ['Stat.datetime', LeadographyIris.occurredAtPred],
  ['Stat.device', LeadographyIris.devicePred],
  ['Stat.ip', LeadographyIris.ipPred],
  ['Stat.latitude', LeadographyIris.latitudePred],
  ['Stat.longitude', LeadographyIris.longitudePred],
  ['Stat.offer_id', LeadographyIris.offerIdPred],
  ['Stat.payout', LeadographyIris.payoutPred],
  ['Stat.region', LeadographyIris.regionPred],
  ['Stat.revenue', LeadographyIris.revenuePred]
]);

// ── Status encode map ────────────────────────────────────────────────────────

const STATUS_ENCODE: Record<string, string> = {
  'approved': 'approved',
  'pending': 'pending',
  'rejected': 'rejected'
};

const field = CanonicalFieldParser.scalarNormalizers;

// ── Detection schema ─────────────────────────────────────────────────────────

const DETECTION_SCHEMA: Readonly<Record<string, unknown>> = {
  '$id': 'urn:leadography:detection:tune',
  'additionalProperties': true,
  'properties': {
    'Stat.conversion_status': {},
    'Stat.datetime': {},
    'Stat.payout': {}
  },
  'required': ['Stat.conversion_status', 'Stat.datetime', 'Stat.payout'],
  'title': 'TUNE detection schema',
  'type': 'object'
} as const;

// ── Encode specs ─────────────────────────────────────────────────────────────

const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
  { 'column': 'Stat.advertiser_sub', 'field': 'campaignId' },
  { 'column': 'Stat.aff_sub', 'field': 'clickId' },
  { 'column': 'Stat.aff_sub2', 'field': 'subid' },
  { 'column': 'Stat.affiliate_id', 'field': 'affiliateId' },
  { 'column': 'Stat.affiliate_info1', 'field': 'transactionId' },
  { 'column': 'Stat.conversion_status', 'field': 'status', 'statusMap': STATUS_ENCODE },
  { 'column': 'Stat.currency', 'field': 'currency' },
  { 'column': 'Stat.datetime', 'field': 'occurredAt' },
  { 'column': 'Stat.offer_id', 'field': 'offerId' },
  { 'column': 'Stat.payout', 'field': 'payout' },
  { 'column': 'Stat.revenue', 'field': 'revenue' }
];

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': AdapterDecoders.postbackFact({
      'approvedAtField': 'Stat.approved_at',
      'buildValue': (row, parsed) => {
        return {
          'affiliateId': field.nullableString(row['Stat.affiliate_id']),
          'approvedAt': parsed.approvedAt,
          'campaignId': field.nullableString(row['Stat.advertiser_sub']),
          'city': field.nullableString(row['Stat.city']),
          'clickId': field.nullableString(row['Stat.aff_sub']),
          'conversionId': null,
          'country': field.nullableString(row['Stat.country_code']),
          'currency': field.nullableString(row['Stat.currency']),
          'device': field.nullableString(row['Stat.device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': field.nullableString(row['Stat.ip']),
          'latitude': field.coord(row['Stat.latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': field.coord(row['Stat.longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': parsed.occurredAt,
          'occurredAtUtc': parsed.occurredAt,
          'offerId': field.nullableString(row['Stat.offer_id']),
          'payout': parsed.payout,
          'platform': 'tune',
          'postalCode': null,
          'recordType': 'postback_fact',
          'region': field.nullableString(row['Stat.region']),
          'rejectedAt': null,
          'revenue': field.amount(row['Stat.revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': field.status(row['Stat.conversion_status']),
          'subid': field.nullableString(row['Stat.aff_sub2']),
          'timezone': null,
          'transactionId': field.nullableString(row['Stat.affiliate_info1']),
          'ttclid': null
        };
      },
      'occurredAtField': 'Stat.datetime',
      'occurredAtNormalizer': CanonicalFieldParser.timestampNormalizers.tuneDateTime,
      'occurredAtReason': 'TUNE: Stat.datetime is missing or unparseable',
      'payoutField': 'Stat.payout',
      'payoutReason': 'TUNE: Stat.payout is missing or unparseable'
    }),
    'detectionSchema': DETECTION_SCHEMA,
    'encode': AdapterEncoders.fields(ENCODE_SPECS),
    'fieldMap': FIELD_MAP,
    'id': 'tune',
    'recordTypes': ['postback_fact']
  };

}
