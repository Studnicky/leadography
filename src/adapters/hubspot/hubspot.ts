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
          'campaignId': null,
          'city': field.trimmedString(row['City']),
          'clickId': null,
          'country': field.trimmedString(row['Country/Region']),
          'crmStatus': field.trimmedString(row['Lifecycle Stage']),
          'duplicateFlag': field.commonBool(row['Duplicate Contact']),
          'email': field.trimmedString(row['Email']),
          'emailValid': field.commonBool(row['Email Validation Status']),
          'fbclid': field.trimmedString(row['fbclid']),
          'gclid': field.trimmedString(row['gclid']),
          'landingPageUrl': null,
          'latitude': field.coord(row['Latitude']),
          'leadId': field.trimmedString(row['Record ID']),
          'localHour': null,
          'localWeekday': null,
          'longitude': field.coord(row['Longitude']),
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': null,
          'phone': field.trimmedString(row['Phone Number']),
          'phoneValid': field.commonBool(row['Phone Validation Status']),
          'platform': 'hubspot',
          'postalCode': field.trimmedString(row['Postal Code']),
          'qualityStatus': LEAD_QUALITY_STATUS[leadQualityKey] ?? null,
          'recordType': 'lead_fact',
          'region': field.trimmedString(row['State/Region']),
          'saleValue': field.nonNegativeNumber(row['Deal Value']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': 'hubspot',
          'status': LEAD_STATUS[leadStatusKey] ?? 'unknown',
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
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

    'encode': ({ record }) => {
      const r = record;
      return {
        'City': String(r['city'] ?? ''),
        'Country/Region': String(r['country'] ?? ''),
        'Create Date': String(r['occurredAt'] ?? ''),
        'Deal Value': field.numericString(r['saleValue']),
        'Duplicate Contact': field.truthFlag(r['duplicateFlag']),
        'Email': String(r['email'] ?? ''),
        'Email Validation Status': field.truthFlag(r['emailValid']),
        'fbclid': String(r['fbclid'] ?? ''),
        'gclid': String(r['gclid'] ?? ''),
        'Latitude': field.numericString(r['latitude']),
        'Lead Status': STATUS_ENCODE[String(r['status'] ?? '')] ?? 'OPEN',
        'Lifecycle Stage': String(r['crmStatus'] ?? ''),
        'Longitude': field.numericString(r['longitude']),
        'Phone Number': String(r['phone'] ?? ''),
        'Phone Validation Status': field.truthFlag(r['phoneValid']),
        'Postal Code': String(r['postalCode'] ?? ''),
        'Record ID': String(r['leadId'] ?? ''),
        'State/Region': String(r['region'] ?? '')
      };
    },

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
