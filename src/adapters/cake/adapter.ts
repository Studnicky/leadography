/**
 * CAKE affiliate postback adapter.
 * Decodes CAKE CSV export rows (postback_fact) into canonical records.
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

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['Affiliate ID', LeadographyIris.affiliateIdPred],
  ['Approval Date', LeadographyIris.approvedAtPred],
  ['City', LeadographyIris.cityPred],
  ['Conversion Date', LeadographyIris.occurredAtPred],
  ['Conversion ID', LeadographyIris.conversionIdPred],
  ['Conversion Status', LeadographyIris.statusPred],
  ['Country', LeadographyIris.countryPred],
  ['Device', LeadographyIris.devicePred],
  ['IP Address', LeadographyIris.ipPred],
  ['Latitude', LeadographyIris.latitudePred],
  ['Longitude', LeadographyIris.longitudePred],
  ['Offer ID', LeadographyIris.offerIdPred],
  ['Price Paid', LeadographyIris.payoutPred],
  ['Price Received', LeadographyIris.revenuePred],
  ['Region (State)', LeadographyIris.regionPred],
  ['Request Session ID', LeadographyIris.clickIdPred],
  ['Sub ID', LeadographyIris.subidPred],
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
  '$id': 'urn:leadography:detection:cake',
  'additionalProperties': true,
  'properties': {
    'Conversion Status': {},
    'Price Paid': {},
    'Request Date': {}
  },
  'required': ['Conversion Status', 'Price Paid', 'Request Date'],
  'title': 'CAKE detection schema',
  'type': 'object'
} as const;

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = Timestamp.parse(row['Conversion Date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'CAKE: Conversion Date is missing or unparseable' };
      }
      const payout = Amount.parse(row['Price Paid']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'CAKE: Price Paid is missing or unparseable' };
      }
      const approvedAt = Timestamp.parse(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': orNull(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': null,
          'city': orNull(row['City']),
          'clickId': orNull(row['Request Session ID']),
          'conversionId': orNull(row['Conversion ID']),
          'country': orNull(row['Country']),
          'currency': null,
          'device': orNull(row['Device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': orNull(row['IP Address']),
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
          'platform': 'cake',
          'postalCode': orNull(row['Zip']),
          'recordType': 'postback_fact',
          'region': orNull(row['Region (State)']),
          'rejectedAt': null,
          'revenue': Amount.parse(row['Price Received']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': Status.normalize(row['Conversion Status']),
          'subid': orNull(row['Sub ID']),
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
        'Conversion Status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Country': String(r['country'] ?? ''),
        'Device': String(r['device'] ?? ''),
        'IP Address': String(r['ip'] ?? ''),
        'Offer ID': String(r['offerId'] ?? ''),
        'Price Paid': String(r['payout'] ?? ''),
        'Price Received': String(r['revenue'] ?? ''),
        'Region (State)': String(r['region'] ?? ''),
        'Request Session ID': String(r['clickId'] ?? ''),
        'Sub ID': String(r['subid'] ?? ''),
        'Transaction ID': String(r['transactionId'] ?? ''),
        'Zip': String(r['postalCode'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'cake',
    'recordTypes': ['postback_fact']
  };

}
