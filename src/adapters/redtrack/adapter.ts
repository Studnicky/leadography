/**
 * RedTrack affiliate adapter.
 * Decodes RedTrack NDJSON rows into canonical click_fact or postback_fact records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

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
      const payout = isClick ? null : CanonicalFieldParser.amount(row['payout']);
      if (!isClick && payout === null) {
        return { 'ok': false, 'reason': 'RedTrack: payout is missing or unparseable for conversion row' };
      }
      const approvedAt = isClick ? null : CanonicalFieldParser.timestampNormalizers.redtrackDateTime(row['approved_at']);
      return {
        'ok': true,
        'recordType': recordType,
        'value': {
          'affiliateId': null,
          'approvedAt': approvedAt,
          'campaignId': CanonicalFieldParser.nullable(row['campaign_id']),
          'city': CanonicalFieldParser.nullable(row['city']),
          'clickId': CanonicalFieldParser.nullable(row['clickid']),
          'conversionId': null,
          'country': CanonicalFieldParser.nullable(row['country']),
          'currency': null,
          'device': CanonicalFieldParser.nullable(row['device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': CanonicalFieldParser.nullable(row['ip']),
          'latitude': CanonicalFieldParser.coord(row['latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': CanonicalFieldParser.coord(row['longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': CanonicalFieldParser.nullable(row['offer_id']),
          'payout': payout,
          'platform': 'redtrack',
          'postalCode': CanonicalFieldParser.nullable(row['postal']),
          'recordType': recordType,
          'region': CanonicalFieldParser.nullable(row['region']),
          'rejectedAt': null,
          'revenue': isClick ? null : CanonicalFieldParser.amount(row['revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': isClick ? null : CanonicalFieldParser.status(row['status']),
          'subid': CanonicalFieldParser.nullable(row['source']),
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => {
      const r = input.record;
      const rawRecordType = r['recordType'];
      const recordTypeStr = typeof rawRecordType === 'string' ? rawRecordType : '';
      const rawStatus = r['status'];
      const statusStr = typeof rawStatus === 'string' ? rawStatus : '';
      const isClickFact = recordTypeStr === 'click_fact';
      return {
        'campaign_id': String(r['campaignId'] ?? ''),
        'city': String(r['city'] ?? ''),
        'clickid': String(r['clickId'] ?? ''),
        'country': String(r['country'] ?? ''),
        'datetime': String(r['occurredAt'] ?? ''),
        'device': String(r['device'] ?? ''),
        'ip': String(r['ip'] ?? ''),
        'offer_id': String(r['offerId'] ?? ''),
        'payout': isClickFact ? '' : String(r['payout'] ?? ''),
        'postal': String(r['postalCode'] ?? ''),
        'region': String(r['region'] ?? ''),
        'revenue': String(r['revenue'] ?? ''),
        'source': String(r['subid'] ?? ''),
        'status': isClickFact ? '' : (STATUS_ENCODE.get(statusStr) ?? statusStr),
        'type': isClickFact ? 'click' : 'conversion'
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'redtrack',
    'recordTypes': ['click_fact', 'postback_fact']
  };

}
