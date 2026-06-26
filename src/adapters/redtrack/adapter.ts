/**
 * RedTrack affiliate adapter.
 * Decodes RedTrack NDJSON rows into canonical click_fact or postback_fact records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

// ── Private helper classes ───────────────────────────────────────────────────

class Amount {
  static parse(s: string | undefined): number | null {
    if (s === undefined || s === '') {
      return null;
    }
    const n = Number(s.replace(/[$,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
}

class Status {
  static normalize(s: string | undefined): string | null {
    if (s === undefined || s === '') {
      return null;
    }
    const lower = s.toLowerCase();
    if (lower === 'approved') {
      return 'approved';
    }
    if (lower === 'rejected' || lower === 'declined') {
      return 'rejected';
    }
    if (lower === 'pending') {
      return 'pending';
    }
    return 'unknown';
  }
}

class Timestamp {
  static parse(s: string | undefined): string | null {
    if (s === undefined || s === '') {
      return null;
    }
    let d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
    const withT = s.replace(' ', 'T');
    d = new Date(withT);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
    const parts = s.split('/');
    if (parts.length === 3) {
      const [mm, dd, yyyy] = parts;
      if (mm !== undefined && dd !== undefined && yyyy !== undefined) {
        d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`);
        if (!Number.isNaN(d.getTime())) {
          return d.toISOString();
        }
      }
    }
    return null;
  }
}

const orNull = (s: string | undefined): string | null => {
  if (s === undefined || s === '') {
    return null;
  }
  return s;
};

// ── Field map ────────────────────────────────────────────────────────────────

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['campaign_id', LeadographyIris.campaignIdPred],
  ['clickid', LeadographyIris.clickIdPred],
  ['country', LeadographyIris.countryPred],
  ['datetime', LeadographyIris.occurredAtPred],
  ['device', LeadographyIris.devicePred],
  ['ip', LeadographyIris.ipPred],
  ['offer_id', LeadographyIris.offerIdPred],
  ['payout', LeadographyIris.payoutPred],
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
      const recordKind = isClick ? 'click_fact' : 'postback_fact';
      const occurredAt = Timestamp.parse(row['datetime']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'RedTrack: datetime is missing or unparseable' };
      }
      const payout = isClick ? null : Amount.parse(row['payout']);
      if (!isClick && payout === null) {
        return { 'ok': false, 'reason': 'RedTrack: payout is missing or unparseable for conversion row' };
      }
      return {
        'ok': true,
        'recordKind': recordKind,
        'value': {
          'affiliateId': null,
          'approvedAt': null,
          'campaignId': orNull(row['campaign_id']),
          'city': null,
          'clickId': orNull(row['clickid']),
          'conversionId': null,
          'country': orNull(row['country']),
          'currency': null,
          'device': orNull(row['device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': orNull(row['ip']),
          'latitude': null,
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': null,
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': null,
          'offerId': orNull(row['offer_id']),
          'payout': payout,
          'platform': 'redtrack',
          'postalCode': null,
          'recordKind': recordKind,
          'region': null,
          'rejectedAt': null,
          'revenue': isClick ? null : Amount.parse(row['revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': isClick ? null : Status.normalize(row['status']),
          'subid': orNull(row['source']),
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => {
      const r = input.record;
      const rawRecordKind = r['recordKind'];
      const recordKindStr = typeof rawRecordKind === 'string' ? rawRecordKind : '';
      const rawStatus = r['status'];
      const statusStr = typeof rawStatus === 'string' ? rawStatus : '';
      const isClickKind = recordKindStr === 'click_fact';
      return {
        'campaign_id': String(r['campaignId'] ?? ''),
        'clickid': String(r['clickId'] ?? ''),
        'country': String(r['country'] ?? ''),
        'datetime': String(r['occurredAt'] ?? ''),
        'device': String(r['device'] ?? ''),
        'ip': String(r['ip'] ?? ''),
        'offer_id': String(r['offerId'] ?? ''),
        'payout': isClickKind ? '' : String(r['payout'] ?? ''),
        'revenue': String(r['revenue'] ?? ''),
        'source': String(r['subid'] ?? ''),
        'status': isClickKind ? '' : (STATUS_ENCODE.get(statusStr) ?? statusStr),
        'type': isClickKind ? 'click' : 'conversion'
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'redtrack',
    'recordKinds': ['click_fact', 'postback_fact']
  };

}
