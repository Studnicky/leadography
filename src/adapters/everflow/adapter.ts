/**
 * Everflow affiliate postback adapter.
 * Decodes Everflow CSV export rows (postback_fact) into canonical records.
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
  ['Affiliate ID', LeadographyIris.affiliateIdPred],
  ['Conversion Date', LeadographyIris.occurredAtPred],
  ['Conversion ID', LeadographyIris.conversionIdPred],
  ['Currency', LeadographyIris.currencyPred],
  ['Offer ID', LeadographyIris.offerIdPred],
  ['Payout', LeadographyIris.payoutPred],
  ['Revenue', LeadographyIris.revenuePred],
  ['Status', LeadographyIris.statusPred],
  ['Sub1', LeadographyIris.campaignIdPred],
  ['Sub2', LeadographyIris.clickIdPred],
  ['Sub3', LeadographyIris.subidPred],
  ['Transaction ID', LeadographyIris.transactionIdPred]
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
    'Click Date': {},
    'Conversion ID': {},
    'Transaction ID': {}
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
      const occurredAt = Timestamp.parse(row['Conversion Date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Everflow: Conversion Date is missing or unparseable' };
      }
      const payout = Amount.parse(row['Payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'Everflow: Payout is missing or unparseable' };
      }
      return {
        'ok': true,
        'recordKind': 'postback_fact',
        'value': {
          'affiliateId': orNull(row['Affiliate ID']),
          'approvedAt': null,
          'campaignId': orNull(row['Sub1']),
          'city': null,
          'clickId': orNull(row['Sub2']),
          'conversionId': orNull(row['Conversion ID']),
          'country': null,
          'currency': orNull(row['Currency']),
          'device': null,
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': null,
          'latitude': null,
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': null,
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': null,
          'offerId': orNull(row['Offer ID']),
          'payout': payout,
          'platform': 'everflow',
          'postalCode': null,
          'recordKind': 'postback_fact',
          'region': null,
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
        'Conversion Date': String(r['occurredAt'] ?? ''),
        'Conversion ID': String(r['conversionId'] ?? ''),
        'Currency': String(r['currency'] ?? ''),
        'Offer ID': String(r['offerId'] ?? ''),
        'Payout': String(r['payout'] ?? ''),
        'Revenue': String(r['revenue'] ?? ''),
        'Status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Sub1': String(r['campaignId'] ?? ''),
        'Sub2': String(r['clickId'] ?? ''),
        'Sub3': String(r['subid'] ?? ''),
        'Transaction ID': String(r['transactionId'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'everflow',
    'recordKinds': ['postback_fact']
  };

}
