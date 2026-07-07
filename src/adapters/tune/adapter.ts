/**
 * TUNE affiliate postback adapter.
 * Decodes TUNE (HasOffers) JSON export rows (postback_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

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
      const payout = CanonicalFieldParser.amount(row['Stat.payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'TUNE: Stat.payout is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.tuneDateTime(row['Stat.approved_at']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': CanonicalFieldParser.nullable(row['Stat.affiliate_id']),
          'approvedAt': approvedAt,
          'campaignId': CanonicalFieldParser.nullable(row['Stat.advertiser_sub']),
          'city': CanonicalFieldParser.nullable(row['Stat.city']),
          'clickId': CanonicalFieldParser.nullable(row['Stat.aff_sub']),
          'conversionId': null,
          'country': CanonicalFieldParser.nullable(row['Stat.country_code']),
          'currency': CanonicalFieldParser.nullable(row['Stat.currency']),
          'device': CanonicalFieldParser.nullable(row['Stat.device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': CanonicalFieldParser.nullable(row['Stat.ip']),
          'latitude': CanonicalFieldParser.coord(row['Stat.latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': CanonicalFieldParser.coord(row['Stat.longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': CanonicalFieldParser.nullable(row['Stat.offer_id']),
          'payout': payout,
          'platform': 'tune',
          'postalCode': null,
          'recordType': 'postback_fact',
          'region': CanonicalFieldParser.nullable(row['Stat.region']),
          'rejectedAt': null,
          'revenue': CanonicalFieldParser.amount(row['Stat.revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': CanonicalFieldParser.status(row['Stat.conversion_status']),
          'subid': CanonicalFieldParser.nullable(row['Stat.aff_sub2']),
          'timezone': null,
          'transactionId': CanonicalFieldParser.nullable(row['Stat.affiliate_info1']),
          'ttclid': null
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => {
      const r = input.record;
      const rawStatus = r['status'];
      const statusStr = typeof rawStatus === 'string' ? rawStatus : '';
      return {
        'Stat.advertiser_sub': String(r['campaignId'] ?? ''),
        'Stat.aff_sub': String(r['clickId'] ?? ''),
        'Stat.aff_sub2': String(r['subid'] ?? ''),
        'Stat.affiliate_id': String(r['affiliateId'] ?? ''),
        'Stat.affiliate_info1': String(r['transactionId'] ?? ''),
        'Stat.conversion_status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Stat.currency': String(r['currency'] ?? ''),
        'Stat.datetime': String(r['occurredAt'] ?? ''),
        'Stat.offer_id': String(r['offerId'] ?? ''),
        'Stat.payout': String(r['payout'] ?? ''),
        'Stat.revenue': String(r['revenue'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'tune',
    'recordTypes': ['postback_fact']
  };

}
