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
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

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

const field = CanonicalFieldParser.scalarNormalizers;

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'City', 'key': 'city' },
  { 'header': 'Contact Id', 'key': 'leadId' },
  { 'header': 'Country', 'key': 'country' },
  { 'header': 'Created', 'key': 'occurredAt' },
  { 'header': 'DND', 'transform': () => 'false' },
  { 'header': 'Email', 'key': 'email' },
  { 'header': 'Email Valid', 'key': 'emailValid', 'transform': (raw) => field.truthFlag(raw) },
  { 'header': 'Latitude', 'key': 'latitude', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Lead Value', 'key': 'saleValue', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Longitude', 'key': 'longitude', 'transform': (raw) => field.numericString(raw) },
  { 'header': 'Phone', 'key': 'phone' },
  { 'header': 'Phone Valid', 'key': 'phoneValid', 'transform': (raw) => field.truthFlag(raw) },
  { 'header': 'Pipeline Stage', 'key': 'status', 'transform': (raw) => STATUS_STAGE[String(raw ?? '')] ?? 'New Lead' },
  { 'header': 'Postal Code', 'key': 'postalCode' },
  { 'header': 'State', 'key': 'region' }
];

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
          ...DecodeDefaults.LEAD_RECORD_NULL_DEFAULTS,
          'city': field.trimmedString(row['City']),
          'country': field.trimmedString(row['Country']),
          'crmStatus': null,
          'duplicateFlag': null,
          'email': field.trimmedString(row['Email']),
          'emailValid': field.commonBool(row['Email Valid']),
          'fbclid': null,
          'gclid': null,
          'latitude': field.coord(row['Latitude']),
          'leadId': field.trimmedString(row['Contact Id']),
          'longitude': field.coord(row['Longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'phone': field.trimmedString(row['Phone']),
          'phoneValid': field.commonBool(row['Phone Valid']),
          'platform': 'highlevel',
          'postalCode': field.trimmedString(row['Postal Code']),
          'qualityStatus': null,
          'recordType': 'lead_fact',
          'region': field.trimmedString(row['State']),
          'saleValue': field.nonNegativeNumber(row['Lead Value']),
          'sourceSystem': 'highlevel',
          'status': PIPELINE_STATUS[stageKey] ?? 'unknown'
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

    'encode': ({ record }) => RowEncoder.encode(ENCODE_COLUMNS, record),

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
