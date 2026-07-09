/**
 * TUNE affiliate postback adapter.
 * Decodes TUNE (HasOffers) JSON export rows (postback_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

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

const STATUS_ENCODE = new Map<string, string>([
  ['approved', 'approved'],
  ['pending', 'pending'],
  ['rejected', 'rejected']
]);

const field = CanonicalFieldParser.scalarNormalizers;

// ── Encode column spec ───────────────────────────────────────────────────────

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'Stat.advertiser_sub', 'key': 'campaignId' },
  { 'header': 'Stat.aff_sub', 'key': 'clickId' },
  { 'header': 'Stat.aff_sub2', 'key': 'subid' },
  { 'header': 'Stat.affiliate_id', 'key': 'affiliateId' },
  { 'header': 'Stat.affiliate_info1', 'key': 'transactionId' },
  {
    'header': 'Stat.conversion_status',
    'key': 'status',
    'transform': (raw) => {
      const statusStr = typeof raw === 'string' ? raw : '';
      return STATUS_ENCODE.get(statusStr) ?? statusStr;
    }
  },
  { 'header': 'Stat.currency', 'key': 'currency' },
  { 'header': 'Stat.datetime', 'key': 'occurredAt' },
  { 'header': 'Stat.offer_id', 'key': 'offerId' },
  { 'header': 'Stat.payout', 'key': 'payout' },
  { 'header': 'Stat.revenue', 'key': 'revenue' }
];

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

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.tuneDateTime(row['Stat.datetime']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'TUNE: Stat.datetime is missing or unparseable' };
      }
      const payout = field.amount(row['Stat.payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'TUNE: Stat.payout is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.tuneDateTime(row['Stat.approved_at']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          ...DecodeDefaults.AFFILIATE_RECORD_NULL_DEFAULTS,
          'affiliateId': field.nullableString(row['Stat.affiliate_id']),
          'approvedAt': approvedAt,
          'campaignId': field.nullableString(row['Stat.advertiser_sub']),
          'city': field.nullableString(row['Stat.city']),
          'clickId': field.nullableString(row['Stat.aff_sub']),
          'conversionId': null,
          'country': field.nullableString(row['Stat.country_code']),
          'currency': field.nullableString(row['Stat.currency']),
          'device': field.nullableString(row['Stat.device']),
          'ip': field.nullableString(row['Stat.ip']),
          'latitude': field.coord(row['Stat.latitude']),
          'longitude': field.coord(row['Stat.longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': field.nullableString(row['Stat.offer_id']),
          'payout': payout,
          'platform': 'tune',
          'postalCode': null,
          'recordType': 'postback_fact',
          'region': field.nullableString(row['Stat.region']),
          'revenue': field.amount(row['Stat.revenue']),
          'status': field.status(row['Stat.conversion_status']),
          'subid': field.nullableString(row['Stat.aff_sub2']),
          'transactionId': field.nullableString(row['Stat.affiliate_info1'])
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'tune',
    'recordTypes': ['postback_fact']
  };

}
