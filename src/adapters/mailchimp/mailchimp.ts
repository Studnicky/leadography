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
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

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

const field = CanonicalFieldParser.scalarNormalizers;

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'CC', 'key': 'country' },
  { 'header': 'Email Address', 'key': 'email' },
  { 'header': 'MEMBER_RATING', 'key': 'memberRating', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'OPTIN_TIME', 'key': 'occurredAt' },
  { 'header': 'REGION', 'key': 'region' },
  { 'header': 'TIMEZONE', 'key': 'timezone' },
  { 'header': 'UNSUB_REASON', 'key': 'status', 'transform': (raw) => STATUS_UNSUB_REASON[String(raw ?? '')] ?? '' },
  {
    'header': 'UNSUB_TIME',
    'key': 'unsubscribe',
    'transform': (raw, record) => (raw === true ? String(record['occurredAt'] ?? '') : '')
  }
];

export namespace Mailchimp {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const email = field.trimmedString(row['Email Address']);
      if (email === null) {
        return { 'ok': false, 'reason': 'Mailchimp row missing Email Address' };
      }
      const occurredAt = CanonicalFieldParser.timestampNormalizers.isoInstant(row['OPTIN_TIME']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Mailchimp row missing OPTIN_TIME' };
      }
      const unsubTime = field.trimmedString(row['UNSUB_TIME']);
      const unsubscribe = unsubTime !== null;
      const unsubReason = field.trimmedString(row['UNSUB_REASON']);
      const complaint = unsubReason !== null && COMPLAINT_REASONS.has(unsubReason);
      const statusKey = unsubReason ?? '';
      return {
        'ok': true,
        'recordType': 'quality_fact',
        'value': {
          ...DecodeDefaults.QUALITY_RECORD_NULL_DEFAULTS,
          'city': null,
          'complaint': complaint,
          'country': field.trimmedString(row['CC']),
          'email': email,
          'latitude': field.coord(row['LATITUDE']),
          'leadId': null,
          'longitude': field.coord(row['LONGITUDE']),
          'memberRating': field.number(row['MEMBER_RATING']),
          'notes': unsubReason,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'phone': null,
          'platform': 'mailchimp',
          'postalCode': null,
          'recordType': 'quality_fact',
          'region': field.trimmedString(row['REGION']),
          'sourceSystem': 'mailchimp',
          'status': UNSUB_REASON_STATUS[statusKey] ?? 'pending',
          'timezone': field.trimmedString(row['TIMEZONE']),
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

    'encode': ({ record }) => RowEncoder.encode(ENCODE_COLUMNS, record),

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
