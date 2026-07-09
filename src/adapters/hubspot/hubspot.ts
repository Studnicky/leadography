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

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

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

const STATUS_ENCODE: Readonly<Record<string, string>> = {
  'approved': 'QUALIFIED',
  'disqualified': 'UNQUALIFIED',
  'pending': 'OPEN',
  'qualified': 'QUALIFIED',
  'rejected': 'UNQUALIFIED',
  'unknown': 'OPEN'
};

const field = CanonicalFieldParser.scalarNormalizers;

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'City', 'key': 'city' },
  { 'header': 'Country/Region', 'key': 'country' },
  { 'header': 'Create Date', 'key': 'occurredAt' },
  { 'header': 'Deal Value', 'key': 'saleValue', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Duplicate Contact', 'key': 'duplicateFlag', 'transform': (raw) => field.truthFlag(raw) },
  { 'header': 'Email', 'key': 'email' },
  { 'header': 'Email Validation Status', 'key': 'emailValid', 'transform': (raw) => field.truthFlag(raw) },
  { 'header': 'fbclid', 'key': 'fbclid' },
  { 'header': 'gclid', 'key': 'gclid' },
  { 'header': 'Latitude', 'key': 'latitude', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Lead Status', 'key': 'status', 'transform': (raw) => STATUS_ENCODE[String(raw ?? '')] ?? 'OPEN' },
  { 'header': 'Lifecycle Stage', 'key': 'crmStatus' },
  { 'header': 'Longitude', 'key': 'longitude', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Phone Number', 'key': 'phone' },
  { 'header': 'Phone Validation Status', 'key': 'phoneValid', 'transform': (raw) => field.truthFlag(raw) },
  { 'header': 'Postal Code', 'key': 'postalCode' },
  { 'header': 'Record ID', 'key': 'leadId' },
  { 'header': 'State/Region', 'key': 'region' }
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

    'encode': ({ record }) => RowEncoder.encode(ENCODE_COLUMNS, record),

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
