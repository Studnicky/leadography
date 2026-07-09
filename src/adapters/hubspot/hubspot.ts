/**
 * HubSpot CRM contacts export adapter.
 *
 * Detection schema keys on Title-Case HubSpot property labels that are
 * absent from all other vendor exports: Record ID, Lead Status, and
 * Email Validation Status. Field-map from HubSpot column names to canonical
 * predicate IRIs. Decode edge-guards raw CSV strings into lead_fact
 * canonical shape; boolean encodings TRUE/true/yes/1 are normalised to true.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';

const LEAD_QUALITY_STATUS: Readonly<Record<string, string>> = {
  'high': 'approved',
  'low': 'disqualified',
  'medium': 'qualified'
};

const LEAD_STATUS: Readonly<Record<string, string>> = {
  'BAD_TIMING': 'pending',
  'IN_PROGRESS': 'pending',
  'NEW': 'pending',
  'OPEN': 'pending',
  'QUALIFIED': 'qualified',
  'UNQUALIFIED': 'disqualified'
};

const STATUS_ENCODE: Record<string, string> = {
  'approved': 'QUALIFIED',
  'disqualified': 'UNQUALIFIED',
  'pending': 'OPEN',
  'qualified': 'QUALIFIED',
  'rejected': 'UNQUALIFIED',
  'unknown': 'OPEN'
};

const field = CanonicalFieldParser.scalarNormalizers;

const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
  { 'column': 'City', 'field': 'city' },
  { 'column': 'Country/Region', 'field': 'country' },
  { 'column': 'Create Date', 'field': 'occurredAt' },
  { 'column': 'Deal Value', 'field': 'saleValue', 'transform': 'numericString' },
  { 'column': 'Duplicate Contact', 'field': 'duplicateFlag', 'transform': 'truthFlag' },
  { 'column': 'Email', 'field': 'email' },
  { 'column': 'Email Validation Status', 'field': 'emailValid', 'transform': 'truthFlag' },
  { 'column': 'fbclid', 'field': 'fbclid' },
  { 'column': 'gclid', 'field': 'gclid' },
  { 'column': 'Latitude', 'field': 'latitude', 'transform': 'numericString' },
  { 'column': 'Lead Status', 'fallback': 'OPEN', 'field': 'status', 'statusMap': STATUS_ENCODE },
  { 'column': 'Lifecycle Stage', 'field': 'crmStatus' },
  { 'column': 'Longitude', 'field': 'longitude', 'transform': 'numericString' },
  { 'column': 'Phone Number', 'field': 'phone' },
  { 'column': 'Phone Validation Status', 'field': 'phoneValid', 'transform': 'truthFlag' },
  { 'column': 'Postal Code', 'field': 'postalCode' },
  { 'column': 'Record ID', 'field': 'leadId' },
  { 'column': 'State/Region', 'field': 'region' }
];

export namespace Hubspot {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const occurredAt = CanonicalFieldParser.timestampNormalizers.hubspotCreateDate(row['Create Date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'HubSpot row missing Create Date' };
      }
      const leadStatusKey = row['Lead Status'] ?? '';
      const leadQualityKey = (row['Lead Quality'] ?? '').toLowerCase();
      return {
        'ok': true,
        'recordType': 'lead_fact',
        'value': {
          ...DecodeDefaults.LEAD_RECORD_NULL_DEFAULTS,
          'city': field.trimmedString(row['City']),
          'country': field.trimmedString(row['Country/Region']),
          'crmStatus': field.trimmedString(row['Lifecycle Stage']),
          'duplicateFlag': field.commonBool(row['Duplicate Contact']),
          'email': field.trimmedString(row['Email']),
          'emailValid': field.commonBool(row['Email Validation Status']),
          'fbclid': field.trimmedString(row['fbclid']),
          'gclid': field.trimmedString(row['gclid']),
          'latitude': field.coord(row['Latitude']),
          'leadId': field.trimmedString(row['Record ID']),
          'longitude': field.coord(row['Longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'phone': field.trimmedString(row['Phone Number']),
          'phoneValid': field.commonBool(row['Phone Validation Status']),
          'platform': 'hubspot',
          'postalCode': field.trimmedString(row['Postal Code']),
          'qualityStatus': LEAD_QUALITY_STATUS[leadQualityKey] ?? null,
          'recordType': 'lead_fact',
          'region': field.trimmedString(row['State/Region']),
          'saleValue': field.nonNegativeNumber(row['Deal Value']),
          'sourceSystem': 'hubspot',
          'status': LEAD_STATUS[leadStatusKey] ?? 'unknown'
        }
      };
    },

    'detectionSchema': {
      'properties': {
        'Email Validation Status': { 'type': 'string' },
        'Lead Status': { 'type': 'string' },
        'Record ID': { 'type': 'string' }
      },
      'required': ['Email Validation Status', 'Lead Status', 'Record ID'],
      'type': 'object'
    },

    'encode': AdapterEncoders.fields(ENCODE_SPECS),

    'fieldMap': new Map<string, string>([
      ['City', LeadographyIris.cityPred],
      ['Country/Region', LeadographyIris.countryPred],
      ['Create Date', LeadographyIris.occurredAtPred],
      ['Deal Value', LeadographyIris.saleValuePred],
      ['Duplicate Contact', LeadographyIris.duplicateFlagPred],
      ['Email', LeadographyIris.emailPred],
      ['Email Validation Status', LeadographyIris.emailValidPred],
      ['fbclid', LeadographyIris.fbclidPred],
      ['gclid', LeadographyIris.gclidPred],
      ['Latitude', LeadographyIris.latitudePred],
      ['Lead Quality', LeadographyIris.qualityStatusPred],
      ['Lead Status', LeadographyIris.statusPred],
      ['Lifecycle Stage', LeadographyIris.crmStatusPred],
      ['Longitude', LeadographyIris.longitudePred],
      ['Phone Number', LeadographyIris.phonePred],
      ['Phone Validation Status', LeadographyIris.phoneValidPred],
      ['Postal Code', LeadographyIris.postalCodePred],
      ['Record ID', LeadographyIris.leadIdPred],
      ['State/Region', LeadographyIris.regionPred]
    ]),

    'id': 'hubspot',
    'recordTypes': ['lead_fact', 'quality_fact']
  };

}
