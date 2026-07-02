/**
 * Everflow affiliate postback adapter.
 * Decodes Everflow CSV export rows (postback_fact / click_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

// ── Private helper classes ───────────────────────────────────────────────────

class Amount {
  static parse(s: number | string | null | undefined): number | null {
    if (s === undefined || s === null || s === '') {
      return null;
    }
    if (typeof s === 'number') {
      return Number.isFinite(s) && s >= 0 ? s : null;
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
  static parse(s: string | null | undefined): string | null {
    if (s === undefined || s === null || s === '') {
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

const orNull = (s: string | null | undefined): string | null => {
  if (s === undefined || s === null || s === '') {
    return null;
  }
  return s;
};

class Coord {
  /** Parse a WGS-84 coordinate (lat or lng); allows negative values. */
  static parse(s: number | string | null | undefined): number | null {
    if (s === undefined || s === null || s === '') { return null; }
    const n = typeof s === 'number' ? s : Number(String(s).trim());
    return Number.isFinite(n) ? n : null;
  }
}

// ── Field map ────────────────────────────────────────────────────────────────

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['Affiliate ID', LeadographyIris.affiliateIdPred],
  ['Approval Date', LeadographyIris.approvedAtPred],
  ['City', LeadographyIris.cityPred],
  ['Click Date', LeadographyIris.occurredAtPred],
  ['Conversion Date', LeadographyIris.occurredAtPred],
  ['Conversion ID', LeadographyIris.conversionIdPred],
  ['Country', LeadographyIris.countryPred],
  ['Currency', LeadographyIris.currencyPred],
  ['Device', LeadographyIris.devicePred],
  ['IP', LeadographyIris.ipPred],
  ['Latitude', LeadographyIris.latitudePred],
  ['Longitude', LeadographyIris.longitudePred],
  ['Offer ID', LeadographyIris.offerIdPred],
  ['Payout', LeadographyIris.payoutPred],
  ['Region (State)', LeadographyIris.regionPred],
  ['Revenue', LeadographyIris.revenuePred],
  ['Status', LeadographyIris.statusPred],
  ['Sub1', LeadographyIris.campaignIdPred],
  ['Sub2', LeadographyIris.clickIdPred],
  ['Sub3', LeadographyIris.subidPred],
  ['Transaction ID', LeadographyIris.transactionIdPred],
  ['Zip', LeadographyIris.postalCodePred]
]);

// ── Status encode map ────────────────────────────────────────────────────────

const STATUS_ENCODE = new Map<string, string>([
  ['approved', 'Approved'],
  ['pending', 'Pending'],
  ['rejected', 'Rejected']
]);

// ── Detection schema ─────────────────────────────────────────────────────────

const DETECTION_SCHEMA: Readonly<Record<string, unknown>> = {
  '$id': 'urn:leadography:detection:everflow',
  'additionalProperties': true,
  'properties': {
    'City': {},
    'Click Date': {},
    'Conversion ID': {},
    'Country': {},
    'Device': {},
    'IP': {},
    'Region (State)': {},
    'Transaction ID': {},
    'Zip': {}
  },
  'required': ['Click Date', 'Conversion ID', 'Transaction ID'],
  'title': 'Everflow detection schema',
  'type': 'object'
} as const;

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      // Classify by Conversion Date presence: absent → click_fact; present → postback_fact.
      const conversionDate = row['Conversion Date'];
      const isClickRow = conversionDate === undefined || conversionDate === null || conversionDate === '';

      if (isClickRow) {
        const occurredAt = Timestamp.parse(row['Click Date']);
        if (occurredAt === null) {
          return { 'ok': false, 'reason': 'Everflow: Click Date is missing or unparseable for click row' };
        }
        return {
          'ok': true,
          'recordType': 'click_fact',
          'value': {
            'affiliateId': orNull(row['Affiliate ID']),
            'approvedAt': null,
            'campaignId': orNull(row['Sub1']),
            'city': orNull(row['City']),
            'clickId': orNull(row['Sub2']),
            'conversionId': null,
            'country': orNull(row['Country']),
            'currency': orNull(row['Currency']),
            'device': orNull(row['Device']),
            'eventName': null,
            'fbclid': null,
            'gclid': null,
            'ip': orNull(row['IP']),
            'latitude': Coord.parse(row['Latitude']),
            'leadId': null,
            'localHour': null,
            'localWeekday': null,
            'longitude': Coord.parse(row['Longitude']),
            'margin': null,
            'msclkid': null,
            'occurredAt': occurredAt,
            'occurredAtUtc': null,
            'offerId': orNull(row['Offer ID']),
            'payout': null,
            'platform': 'everflow',
            'postalCode': orNull(row['Zip']),
            'recordType': 'click_fact',
            'region': orNull(row['Region (State)']),
            'rejectedAt': null,
            'revenue': null,
            'sourceFileId': null,
            'sourceRowNumber': null,
            'sourceSystem': null,
            'status': null,
            'subid': orNull(row['Sub3']),
            'timezone': null,
            'transactionId': orNull(row['Transaction ID']),
            'ttclid': null
          }
        };
      }

      // postback_fact path
      const occurredAt = Timestamp.parse(conversionDate);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Everflow: Conversion Date is missing or unparseable' };
      }
      const payout = Amount.parse(row['Payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'Everflow: Payout is missing or unparseable' };
      }
      const approvedAt = Timestamp.parse(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': orNull(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': orNull(row['Sub1']),
          'city': orNull(row['City']),
          'clickId': orNull(row['Sub2']),
          'conversionId': orNull(row['Conversion ID']),
          'country': orNull(row['Country']),
          'currency': orNull(row['Currency']),
          'device': orNull(row['Device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': orNull(row['IP']),
          'latitude': Coord.parse(row['Latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': Coord.parse(row['Longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': null,
          'offerId': orNull(row['Offer ID']),
          'payout': payout,
          'platform': 'everflow',
          'postalCode': orNull(row['Zip']),
          'recordType': 'postback_fact',
          'region': orNull(row['Region (State)']),
          'rejectedAt': null,
          'revenue': Amount.parse(row['Revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': Status.normalize(row['Status']),
          'subid': orNull(row['Sub3']),
          'timezone': null,
          'transactionId': orNull(row['Transaction ID']),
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
        'Affiliate ID': String(r['affiliateId'] ?? ''),
        'City': String(r['city'] ?? ''),
        'Conversion Date': String(r['occurredAt'] ?? ''),
        'Conversion ID': String(r['conversionId'] ?? ''),
        'Country': String(r['country'] ?? ''),
        'Currency': String(r['currency'] ?? ''),
        'Device': String(r['device'] ?? ''),
        'IP': String(r['ip'] ?? ''),
        'Offer ID': String(r['offerId'] ?? ''),
        'Payout': String(r['payout'] ?? ''),
        'Region (State)': String(r['region'] ?? ''),
        'Revenue': String(r['revenue'] ?? ''),
        'Status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Sub1': String(r['campaignId'] ?? ''),
        'Sub2': String(r['clickId'] ?? ''),
        'Sub3': String(r['subid'] ?? ''),
        'Transaction ID': String(r['transactionId'] ?? ''),
        'Zip': String(r['postalCode'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'everflow',
    'recordTypes': ['click_fact', 'postback_fact']
  };

}
