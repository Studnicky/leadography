/**
 * Mailchimp audience/unsubscribes export adapter.
 *
 * Detection schema keys on MEMBER_RATING and UNSUB_REASON — UPPERCASE
 * merge-tag columns present only in Mailchimp exports — plus Email Address
 * (Mailchimp's email column, distinct from Klaviyo's plain Email). Field-map
 * from Mailchimp column names to canonical predicate IRIs. Decode
 * edge-guards raw CSV strings into quality_fact canonical shape; a non-empty
 * UNSUB_TIME signals an active unsubscribe.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

const COMPLAINT_REASONS = new Set<string>(['ABUSE', 'INAPPROPRIATE']);

const UNSUB_REASON_STATUS: Readonly<Record<string, string>> = {
  'ABUSE': 'rejected',
  'INAPPROPRIATE': 'rejected',
  'MANUAL': 'rejected',
  'NORMAL': 'rejected'
};

const STATUS_UNSUB_REASON: Readonly<Record<string, string>> = {
  'approved': '',
  'disqualified': 'MANUAL',
  'pending': '',
  'qualified': '',
  'rejected': 'NORMAL',
  'unknown': ''
};

// Module-internal field coercion helpers grouped by output type.
const field = {
  'num': (value: string | undefined): number | null => {
    if (value === undefined || value.trim() === '') { return null; }
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  },
  'numStr': (value: unknown): string => {
    if (value !== null && value !== undefined) { return String(value); }
    return '';
  },
  'str': (value: string | undefined): string | null => {
    if (value === undefined || value.trim() === '') { return null; }
    return value.trim();
  }
};

export namespace Mailchimp {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const email = field.str(row['Email Address']);
      if (email === null) {
        return { 'ok': false, 'reason': 'Mailchimp row missing Email Address' };
      }
      const occurredAt = CanonicalFieldParser.timestampNormalizers.isoInstant(row['OPTIN_TIME']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Mailchimp row missing OPTIN_TIME' };
      }
      const unsubTime = field.str(row['UNSUB_TIME']);
      const unsubscribe = unsubTime !== null;
      const unsubReason = field.str(row['UNSUB_REASON']);
      const complaint = unsubReason !== null && COMPLAINT_REASONS.has(unsubReason);
      const statusKey = unsubReason ?? '';
      return {
        'ok': true,
        'recordType': 'quality_fact',
        'value': {
          'campaignId': null,
          'city': null,
          'clickId': null,
          'complaint': complaint,
          'country': field.str(row['CC']),
          'email': email,
          'fbclid': null,
          'gclid': null,
          'latitude': field.num(row['LATITUDE']),
          'leadId': null,
          'lifecycleStage': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': field.num(row['LONGITUDE']),
          'memberRating': field.num(row['MEMBER_RATING']),
          'msclkid': null,
          'notes': unsubReason,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': null,
          'phone': null,
          'platform': 'mailchimp',
          'postalCode': null,
          'recordType': 'quality_fact',
          'refundValue': null,
          'region': field.str(row['REGION']),
          'saleValue': null,
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': 'mailchimp',
          'status': UNSUB_REASON_STATUS[statusKey] ?? 'pending',
          'subid': null,
          'timezone': field.str(row['TIMEZONE']),
          'transactionId': null,
          'ttclid': null,
          'unsubscribe': unsubscribe
        }
      };
    },

    'detectionSchema': {
      'properties': {
        'Email Address': { 'type': 'string' },
        'MEMBER_RATING': { 'type': 'string' },
        'UNSUB_REASON': { 'type': 'string' }
      },
      'required': ['Email Address', 'MEMBER_RATING', 'UNSUB_REASON'],
      'type': 'object'
    },

    'encode': ({ record }) => {
      const r = record;
      const statusKey = String(r['status'] ?? '');
      return {
        'CC': String(r['country'] ?? ''),
        'Email Address': String(r['email'] ?? ''),
        'MEMBER_RATING': field.numStr(r['memberRating']),
        'OPTIN_TIME': String(r['occurredAt'] ?? ''),
        'REGION': String(r['region'] ?? ''),
        'TIMEZONE': String(r['timezone'] ?? ''),
        'UNSUB_REASON': STATUS_UNSUB_REASON[statusKey] ?? '',
        'UNSUB_TIME': r['unsubscribe'] === true ? String(r['occurredAt'] ?? '') : ''
      };
    },

    'fieldMap': new Map<string, string>([
      ['CC', LeadographyIris.countryPred],
      ['Email Address', LeadographyIris.emailPred],
      ['LATITUDE', LeadographyIris.latitudePred],
      ['LONGITUDE', LeadographyIris.longitudePred],
      ['MEMBER_RATING', LeadographyIris.qualityStatusPred],
      ['OPTIN_TIME', LeadographyIris.occurredAtPred],
      ['REGION', LeadographyIris.regionPred],
      ['TIMEZONE', LeadographyIris.timezonePred],
      ['UNSUB_REASON', LeadographyIris.notesPred],
      ['UNSUB_TIME', LeadographyIris.approvedAtPred]
    ]),

    'id': 'mailchimp',
    'recordTypes': ['quality_fact']
  };

}
