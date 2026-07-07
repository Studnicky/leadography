/**
 * GoHighLevel CRM contacts export adapter.
 *
 * Detection schema keys on Contact Id, Pipeline Stage, and DND — columns
 * absent from HubSpot (Record ID / Lead Status / Email Validation Status)
 * and absent from ESP exports. Field-map from HighLevel column names to
 * canonical predicate IRIs. Decode edge-guards raw CSV strings into
 * lead_fact canonical shape; boolean encodings TRUE/true/yes are normalised
 * to true.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

const PIPELINE_STATUS: Readonly<Record<string, string>> = {
  'Contacted': 'pending',
  'Disqualified': 'disqualified',
  'New Lead': 'pending',
  'Qualified': 'qualified',
  'Won': 'approved'
};

const STATUS_STAGE: Readonly<Record<string, string>> = {
  'approved': 'Won',
  'disqualified': 'Disqualified',
  'pending': 'New Lead',
  'qualified': 'Qualified',
  'rejected': 'Disqualified',
  'unknown': 'New Lead'
};

// Module-internal field coercion helpers grouped by output type.
const field = {
  'bool': (value: string | undefined): boolean | null => {
    if (value === undefined || value.trim() === '') { return null; }
    const v = value.trim().toLowerCase();
    if (v === 'true' || v === 'yes' || v === '1') { return true; }
    if (v === 'false' || v === 'no' || v === '0') { return false; }
    return null;
  },
  /** Parse a WGS-84 coordinate (latitude or longitude); allows negative values. */
  'coord': (value: string | undefined): number | null => {
    if (value === undefined || value.trim() === '') { return null; }
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  },
  'flag': (value: unknown): string => {
    if (value === true) { return 'true'; }
    if (value === false) { return 'false'; }
    return '';
  },
  'num': (value: string | undefined): number | null => {
    if (value === undefined || value.trim() === '') { return null; }
    const cleaned = value.trim().replace(/[$,]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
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

export namespace Highlevel {

  export const adapter: AdapterModule.Type = {
    'decode': ({ row }) => {
      const occurredAt = CanonicalFieldParser.timestampNormalizers.highlevelCreated(row['Created']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'HighLevel row missing Created timestamp' };
      }
      const stageKey = row['Pipeline Stage'] ?? '';
      return {
        'ok': true,
        'recordType': 'lead_fact',
        'value': {
          'campaignId': null,
          'city': field.str(row['City']),
          'clickId': null,
          'country': field.str(row['Country']),
          'crmStatus': null,
          'duplicateFlag': null,
          'email': field.str(row['Email']),
          'emailValid': field.bool(row['Email Valid']),
          'fbclid': null,
          'gclid': null,
          'landingPageUrl': null,
          'latitude': field.coord(row['Latitude']),
          'leadId': field.str(row['Contact Id']),
          'localHour': null,
          'localWeekday': null,
          'longitude': field.coord(row['Longitude']),
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': null,
          'phone': field.str(row['Phone']),
          'phoneValid': field.bool(row['Phone Valid']),
          'platform': 'highlevel',
          'postalCode': field.str(row['Postal Code']),
          'qualityStatus': null,
          'recordType': 'lead_fact',
          'region': field.str(row['State']),
          'saleValue': field.num(row['Lead Value']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': 'highlevel',
          'status': PIPELINE_STATUS[stageKey] ?? 'unknown',
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        }
      };
    },

    'detectionSchema': {
      'properties': {
        'Contact Id': { 'type': 'string' },
        'DND': { 'type': 'string' },
        'Pipeline Stage': { 'type': 'string' }
      },
      'required': ['Contact Id', 'DND', 'Pipeline Stage'],
      'type': 'object'
    },

    'encode': ({ record }) => {
      const r = record;
      return {
        'City': String(r['city'] ?? ''),
        'Contact Id': String(r['leadId'] ?? ''),
        'Country': String(r['country'] ?? ''),
        'Created': String(r['occurredAt'] ?? ''),
        'DND': 'false',
        'Email': String(r['email'] ?? ''),
        'Email Valid': field.flag(r['emailValid']),
        'Latitude': field.numStr(r['latitude']),
        'Lead Value': field.numStr(r['saleValue']),
        'Longitude': field.numStr(r['longitude']),
        'Phone': String(r['phone'] ?? ''),
        'Phone Valid': field.flag(r['phoneValid']),
        'Pipeline Stage': STATUS_STAGE[String(r['status'] ?? '')] ?? 'New Lead',
        'Postal Code': String(r['postalCode'] ?? ''),
        'State': String(r['region'] ?? '')
      };
    },

    'fieldMap': new Map<string, string>([
      ['Attribution Source', LeadographyIris.sourceSystemPred],
      ['City', LeadographyIris.cityPred],
      ['Contact Id', LeadographyIris.leadIdPred],
      ['Country', LeadographyIris.countryPred],
      ['Created', LeadographyIris.occurredAtPred],
      ['Email', LeadographyIris.emailPred],
      ['Email Valid', LeadographyIris.emailValidPred],
      ['Latitude', LeadographyIris.latitudePred],
      ['Lead Value', LeadographyIris.saleValuePred],
      ['Longitude', LeadographyIris.longitudePred],
      ['Phone', LeadographyIris.phonePred],
      ['Phone Valid', LeadographyIris.phoneValidPred],
      ['Pipeline Stage', LeadographyIris.statusPred],
      ['Postal Code', LeadographyIris.postalCodePred],
      ['State', LeadographyIris.regionPred]
    ]),

    'id': 'highlevel',
    'recordTypes': ['lead_fact', 'quality_fact']
  };

}
