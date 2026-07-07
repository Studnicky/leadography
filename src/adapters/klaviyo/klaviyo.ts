/**
 * Klaviyo profiles/suppression export adapter.
 *
 * Detection schema keys on Klaviyo ID, Email Marketing Consent, and
 * Suppression Reason — columns absent from CRM exports and from Mailchimp
 * (which uses UPPERCASE merge tags). Field-map from Klaviyo column names
 * to canonical predicate IRIs. Decode edge-guards raw CSV strings into
 * quality_fact canonical shape; Suppressed boolean encodings true/TRUE/1
 * are normalised to true. Rows without a usable timestamp (Last Open or
 * Last Click) are rejected.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

const CONSENT_STATUS: Readonly<Record<string, string>> = {
  'NEVER_SUBSCRIBED': 'pending',
  'SUBSCRIBED': 'approved',
  'UNSUBSCRIBED': 'rejected'
};

const STATUS_CONSENT: Readonly<Record<string, string>> = {
  'approved': 'SUBSCRIBED',
  'disqualified': 'UNSUBSCRIBED',
  'pending': 'NEVER_SUBSCRIBED',
  'qualified': 'SUBSCRIBED',
  'rejected': 'UNSUBSCRIBED',
  'unknown': 'NEVER_SUBSCRIBED'
};

const COMPLAINT_REASONS = new Set<string>(['HARD_BOUNCE', 'SPAM_COMPLAINT']);

// Module-internal field coercion helpers grouped by output type.
const field = {
  'bool': (value: string | undefined): boolean | null => {
    if (value === undefined || value.trim() === '') { return null; }
    const v = value.trim().toLowerCase();
    if (v === 'true' || v === 'yes' || v === '1') { return true; }
    if (v === 'false' || v === 'no' || v === '0') { return false; }
    return null;
  },
  'flag': (value: unknown): string => {
    if (value === true) { return 'true'; }
    if (value === false) { return 'false'; }
    return '';
  },
  'str': (value: string | undefined): string | null => {
    if (value === undefined || value.trim() === '') { return null; }
    return value.trim();
  }
};

export namespace Klaviyo {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const email = field.str(row['Email']);
      if (email === null) {
        return { 'ok': false, 'reason': 'Klaviyo row missing Email' };
      }
      const occurredAt = CanonicalFieldParser.timestampNormalizers.isoInstant(row['Last Open'])
        ?? CanonicalFieldParser.timestampNormalizers.isoInstant(row['Last Click']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Klaviyo row missing usable timestamp (Last Open or Last Click)' };
      }
      const consentKey = row['Email Marketing Consent'] ?? '';
      const suppressed = field.bool(row['Suppressed']);
      const suppressionReason = field.str(row['Suppression Reason']);
      return {
        'ok': true,
        'recordType': 'quality_fact',
        'value': {
          'campaignId': null,
          'city': field.str(row['City']),
          'clickId': null,
          'complaint': suppressionReason !== null && COMPLAINT_REASONS.has(suppressionReason),
          'country': field.str(row['Country']),
          'email': email,
          'fbclid': null,
          'gclid': null,
          'latitude': null,
          'leadId': field.str(row['Klaviyo ID']),
          'lifecycleStage': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': null,
          'msclkid': null,
          'notes': suppressionReason,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': null,
          'phone': field.str(row['Phone Number']),
          'platform': 'klaviyo',
          'postalCode': field.str(row['Zip']),
          'recordType': 'quality_fact',
          'refundValue': null,
          'region': field.str(row['Region']),
          'saleValue': null,
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': 'klaviyo',
          'status': CONSENT_STATUS[consentKey] ?? 'unknown',
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null,
          'unsubscribe': suppressed ?? false
        }
      };
    },

    'detectionSchema': {
      'properties': {
        'Email Marketing Consent': { 'type': 'string' },
        'Klaviyo ID': { 'type': 'string' },
        'Suppression Reason': { 'type': 'string' }
      },
      'required': ['Email Marketing Consent', 'Klaviyo ID', 'Suppression Reason'],
      'type': 'object'
    },

    'encode': ({ record }) => {
      const r = record;
      return {
        'City': String(r['city'] ?? ''),
        'Country': String(r['country'] ?? ''),
        'Email': String(r['email'] ?? ''),
        'Email Marketing Consent': STATUS_CONSENT[String(r['status'] ?? '')] ?? 'NEVER_SUBSCRIBED',
        'Klaviyo ID': String(r['leadId'] ?? ''),
        'Phone Number': String(r['phone'] ?? ''),
        'Region': String(r['region'] ?? ''),
        'Suppressed': field.flag(r['unsubscribe']),
        'Suppression Reason': String(r['notes'] ?? ''),
        'Zip': String(r['postalCode'] ?? '')
      };
    },

    'fieldMap': new Map<string, string>([
      ['City', LeadographyIris.cityPred],
      ['Country', LeadographyIris.countryPred],
      ['Email', LeadographyIris.emailPred],
      ['Email Marketing Consent', LeadographyIris.statusPred],
      ['Klaviyo ID', LeadographyIris.leadIdPred],
      ['Phone Number', LeadographyIris.phonePred],
      ['Region', LeadographyIris.regionPred],
      ['Suppressed', LeadographyIris.unsubscribePred],
      ['Suppression Reason', LeadographyIris.notesPred],
      ['Zip', LeadographyIris.postalCodePred]
    ]),

    'id': 'klaviyo',
    'recordTypes': ['quality_fact']
  };

}
