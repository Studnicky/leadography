/**
 * TUNE affiliate postback adapter.
 * Decodes TUNE (HasOffers) JSON export rows (postback_fact) into canonical records.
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

  /** Parse a timestamp string and return epoch milliseconds, or null on failure. */
  static parseMs(s: string | undefined): number | null {
    const iso = Timestamp.parse(s);
    if (iso === null) {
      return null;
    }
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
}

const orNull = (s: string | undefined): string | null => {
  if (s === undefined || s === '') {
    return null;
  }
  return s;
};

class Coord {
  /** Parse a WGS-84 coordinate (lat or lng); allows negative values. */
  static parse(v: number | string | null | undefined): number | null {
    if (v === undefined || v === null || v === '') { return null; }
    const n = typeof v === 'number' ? v : Number(String(v).trim());
    return Number.isFinite(n) ? n : null;
  }
}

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
      const occurredAt = Timestamp.parse(row['Stat.datetime']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'TUNE: Stat.datetime is missing or unparseable' };
      }
      const payout = Amount.parse(row['Stat.payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'TUNE: Stat.payout is missing or unparseable' };
      }
      const approvedAt = Timestamp.parse(row['Stat.approved_at']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': orNull(row['Stat.affiliate_id']),
          'approvedAt': approvedAt,
          'campaignId': orNull(row['Stat.advertiser_sub']),
          'city': orNull(row['Stat.city']),
          'clickId': orNull(row['Stat.aff_sub']),
          'conversionId': null,
          'country': orNull(row['Stat.country_code']),
          'currency': orNull(row['Stat.currency']),
          'device': orNull(row['Stat.device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': orNull(row['Stat.ip']),
          'latitude': Coord.parse(row['Stat.latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': Coord.parse(row['Stat.longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': null,
          'offerId': orNull(row['Stat.offer_id']),
          'payout': payout,
          'platform': 'tune',
          'postalCode': null,
          'recordType': 'postback_fact',
          'region': orNull(row['Stat.region']),
          'rejectedAt': null,
          'revenue': Amount.parse(row['Stat.revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': Status.normalize(row['Stat.conversion_status']),
          'subid': orNull(row['Stat.aff_sub2']),
          'timezone': null,
          'transactionId': orNull(row['Stat.affiliate_info1']),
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
