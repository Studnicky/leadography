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
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';

const CONSENT_STATUS: Readonly<Record<string, string>> = {
  'NEVER_SUBSCRIBED': 'pending',
  'SUBSCRIBED': 'approved',
  'UNSUBSCRIBED': 'rejected'
};

const STATUS_CONSENT: Record<string, string> = {
  'approved': 'SUBSCRIBED',
  'disqualified': 'UNSUBSCRIBED',
  'pending': 'NEVER_SUBSCRIBED',
  'qualified': 'SUBSCRIBED',
  'rejected': 'UNSUBSCRIBED',
  'unknown': 'NEVER_SUBSCRIBED'
};

const COMPLAINT_REASONS = new Set<string>(['HARD_BOUNCE', 'SPAM_COMPLAINT']);

const field = CanonicalFieldParser.scalarNormalizers;

const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
  { 'column': 'City', 'field': 'city' },
  { 'column': 'Country', 'field': 'country' },
  { 'column': 'Email', 'field': 'email' },
  { 'column': 'Email Marketing Consent', 'fallback': 'NEVER_SUBSCRIBED', 'field': 'status', 'statusMap': STATUS_CONSENT },
  { 'column': 'Klaviyo ID', 'field': 'leadId' },
  { 'column': 'Phone Number', 'field': 'phone' },
  { 'column': 'Region', 'field': 'region' },
  { 'column': 'Suppressed', 'field': 'unsubscribe', 'transform': 'truthFlag' },
  { 'column': 'Suppression Reason', 'field': 'notes' },
  { 'column': 'Zip', 'field': 'postalCode' }
];

export namespace Klaviyo {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const email = field.trimmedString(row['Email']);
      if (email === null) {
        return { 'ok': false, 'reason': 'Klaviyo row missing Email' };
      }
      const occurredAt = CanonicalFieldParser.timestampNormalizers.isoInstant(row['Last Open'])
        ?? CanonicalFieldParser.timestampNormalizers.isoInstant(row['Last Click']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Klaviyo row missing usable timestamp (Last Open or Last Click)' };
      }
      const consentKey = row['Email Marketing Consent'] ?? '';
      const suppressed = field.commonBool(row['Suppressed']);
      const suppressionReason = field.trimmedString(row['Suppression Reason']);
      return {
        'ok': true,
        'recordType': 'quality_fact',
        'value': {
          ...DecodeDefaults.QUALITY_RECORD_NULL_DEFAULTS,
          'city': field.trimmedString(row['City']),
          'complaint': suppressionReason !== null && COMPLAINT_REASONS.has(suppressionReason),
          'country': field.trimmedString(row['Country']),
          'email': email,
          'latitude': null,
          'leadId': field.trimmedString(row['Klaviyo ID']),
          'longitude': null,
          'notes': suppressionReason,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'phone': field.trimmedString(row['Phone Number']),
          'platform': 'klaviyo',
          'postalCode': field.trimmedString(row['Zip']),
          'recordType': 'quality_fact',
          'region': field.trimmedString(row['Region']),
          'sourceSystem': 'klaviyo',
          'status': CONSENT_STATUS[consentKey] ?? 'unknown',
          'timezone': null,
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

    'encode': AdapterEncoders.fields(ENCODE_SPECS),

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
