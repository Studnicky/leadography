/**
 * RedTrack affiliate adapter.
 * Decodes RedTrack NDJSON rows into canonical click_fact or postback_fact records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

// ── Field map ────────────────────────────────────────────────────────────────

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['approved_at', LeadographyIris.approvedAtPred],
  ['campaign_id', LeadographyIris.campaignIdPred],
  ['city', LeadographyIris.cityPred],
  ['clickid', LeadographyIris.clickIdPred],
  ['country', LeadographyIris.countryPred],
  ['datetime', LeadographyIris.occurredAtPred],
  ['device', LeadographyIris.devicePred],
  ['ip', LeadographyIris.ipPred],
  ['latitude', LeadographyIris.latitudePred],
  ['longitude', LeadographyIris.longitudePred],
  ['offer_id', LeadographyIris.offerIdPred],
  ['payout', LeadographyIris.payoutPred],
  ['postal', LeadographyIris.postalCodePred],
  ['region', LeadographyIris.regionPred],
  ['revenue', LeadographyIris.revenuePred],
  ['source', LeadographyIris.subidPred],
  ['status', LeadographyIris.statusPred]
]);

// ── Status encode map ────────────────────────────────────────────────────────

const STATUS_ENCODE = new Map<string, string>([
  ['approved', 'APPROVED'],
  ['pending', 'PENDING'],
  ['rejected', 'DECLINED']
]);

const field = CanonicalFieldParser.scalarNormalizers;

// ── Encode column spec ───────────────────────────────────────────────────────

const isClickFactRecord = (record: Readonly<Record<string, unknown>>): boolean => record['recordType'] === 'click_fact';

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'campaign_id', 'key': 'campaignId' },
  { 'header': 'city', 'key': 'city' },
  { 'header': 'clickid', 'key': 'clickId' },
  { 'header': 'country', 'key': 'country' },
  { 'header': 'datetime', 'key': 'occurredAt' },
  { 'header': 'device', 'key': 'device' },
  { 'header': 'ip', 'key': 'ip' },
  { 'header': 'offer_id', 'key': 'offerId' },
  {
    'header': 'payout',
    'key': 'payout',
    'transform': (raw, record) => (isClickFactRecord(record) ? '' : String(raw ?? ''))
  },
  { 'header': 'postal', 'key': 'postalCode' },
  { 'header': 'region', 'key': 'region' },
  { 'header': 'revenue', 'key': 'revenue' },
  { 'header': 'source', 'key': 'subid' },
  {
    'header': 'status',
    'key': 'status',
    'transform': (raw, record) => {
      if (isClickFactRecord(record)) {
        return '';
      }
      const statusStr = typeof raw === 'string' ? raw : '';
      return STATUS_ENCODE.get(statusStr) ?? statusStr;
    }
  },
  {
    'header': 'type',
    'key': 'recordType',
    'transform': (raw) => (raw === 'click_fact' ? 'click' : 'conversion')
  }
];

// ── Detection schema ─────────────────────────────────────────────────────────

const DETECTION_SCHEMA: Readonly<Record<string, unknown>> = {
  '$id': 'urn:leadography:detection:redtrack',
  'additionalProperties': true,
  'properties': {
    'campaign_id': {},
    'clickid': {},
    'type': {}
  },
  'required': ['campaign_id', 'clickid', 'type'],
  'title': 'RedTrack detection schema',
  'type': 'object'
} as const;

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const rawType = row['type'];
      const isClick = rawType === 'click';
      const recordType = isClick ? 'click_fact' : 'postback_fact';
      const occurredAt = CanonicalFieldParser.timestampNormalizers.redtrackDateTime(row['datetime']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'RedTrack: datetime is missing or unparseable' };
      }
      const payout = isClick ? null : field.amount(row['payout']);
      if (!isClick && payout === null) {
        return { 'ok': false, 'reason': 'RedTrack: payout is missing or unparseable for conversion row' };
      }
      const approvedAt = isClick ? null : CanonicalFieldParser.timestampNormalizers.redtrackDateTime(row['approved_at']);
      return {
        'ok': true,
        'recordType': recordType,
        'value': {
          ...DecodeDefaults.AFFILIATE_RECORD_NULL_DEFAULTS,
          'affiliateId': null,
          'approvedAt': approvedAt,
          'campaignId': field.nullableString(row['campaign_id']),
          'city': field.nullableString(row['city']),
          'clickId': field.nullableString(row['clickid']),
          'conversionId': null,
          'country': field.nullableString(row['country']),
          'currency': null,
          'device': field.nullableString(row['device']),
          'ip': field.nullableString(row['ip']),
          'latitude': field.coord(row['latitude']),
          'longitude': field.coord(row['longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': field.nullableString(row['offer_id']),
          'payout': payout,
          'platform': 'redtrack',
          'postalCode': field.nullableString(row['postal']),
          'recordType': recordType,
          'region': field.nullableString(row['region']),
          'revenue': isClick ? null : field.amount(row['revenue']),
          'status': isClick ? null : field.status(row['status']),
          'subid': field.nullableString(row['source']),
          'transactionId': null
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'redtrack',
    'recordTypes': ['click_fact', 'postback_fact']
  };

}
