/**
 * CAKE affiliate postback adapter.
 * Decodes CAKE CSV export rows (postback_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';
import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { AdapterDecoders } from '../shared/AdapterDecoders.js';
import { AdapterEncoders } from '../shared/AdapterEncoders.js';

// ── Field map ────────────────────────────────────────────────────────────────

const FIELD_MAP: ReadonlyMap<string, string> = new Map([
  ['Affiliate ID', LeadographyIris.affiliateIdPred],
  ['Approval Date', LeadographyIris.approvedAtPred],
  ['City', LeadographyIris.cityPred],
  ['Conversion Date', LeadographyIris.occurredAtPred],
  ['Conversion ID', LeadographyIris.conversionIdPred],
  ['Conversion Status', LeadographyIris.statusPred],
  ['Country', LeadographyIris.countryPred],
  ['Device', LeadographyIris.devicePred],
  ['IP Address', LeadographyIris.ipPred],
  ['Latitude', LeadographyIris.latitudePred],
  ['Longitude', LeadographyIris.longitudePred],
  ['Offer ID', LeadographyIris.offerIdPred],
  ['Price Paid', LeadographyIris.payoutPred],
  ['Price Received', LeadographyIris.revenuePred],
  ['Region (State)', LeadographyIris.regionPred],
  ['Request Session ID', LeadographyIris.clickIdPred],
  ['Sub ID', LeadographyIris.subidPred],
  ['Transaction ID', LeadographyIris.transactionIdPred],
  ['Zip', LeadographyIris.postalCodePred]
]);

// ── Status encode map ────────────────────────────────────────────────────────

const STATUS_ENCODE: Record<string, string> = {
  'approved': 'Approved',
  'pending': 'Pending',
  'rejected': 'Rejected'
};

const field = CanonicalFieldParser.scalarNormalizers;

// ── Detection schema ─────────────────────────────────────────────────────────

const DETECTION_SCHEMA: Readonly<Record<string, unknown>> = {
  '$id': 'urn:leadography:detection:cake',
  'additionalProperties': true,
  'properties': {
    'Conversion Status': {},
    'Price Paid': {},
    'Request Date': {}
  },
  'required': ['Conversion Status', 'Price Paid', 'Request Date'],
  'title': 'CAKE detection schema',
  'type': 'object'
} as const;

// ── Encode specs ─────────────────────────────────────────────────────────────

const ENCODE_SPECS: readonly FieldEncoderSpec.Type[] = [
  { 'column': 'Affiliate ID', 'field': 'affiliateId' },
  { 'column': 'City', 'field': 'city' },
  { 'column': 'Conversion Date', 'field': 'occurredAt' },
  { 'column': 'Conversion ID', 'field': 'conversionId' },
  { 'column': 'Conversion Status', 'field': 'status', 'statusMap': STATUS_ENCODE },
  { 'column': 'Country', 'field': 'country' },
  { 'column': 'Device', 'field': 'device' },
  { 'column': 'IP Address', 'field': 'ip' },
  { 'column': 'Offer ID', 'field': 'offerId' },
  { 'column': 'Price Paid', 'field': 'payout' },
  { 'column': 'Price Received', 'field': 'revenue' },
  { 'column': 'Region (State)', 'field': 'region' },
  { 'column': 'Request Session ID', 'field': 'clickId' },
  { 'column': 'Sub ID', 'field': 'subid' },
  { 'column': 'Transaction ID', 'field': 'transactionId' },
  { 'column': 'Zip', 'field': 'postalCode' }
];

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': AdapterDecoders.postbackFact({
      'approvedAtField': 'Approval Date',
      'buildValue': (row, parsed) => {
        return {
          'affiliateId': field.nullableString(row['Affiliate ID']),
          'approvedAt': parsed.approvedAt,
          'campaignId': null,
          'city': field.nullableString(row['City']),
          'clickId': field.nullableString(row['Request Session ID']),
          'conversionId': field.nullableString(row['Conversion ID']),
          'country': field.nullableString(row['Country']),
          'currency': null,
          'device': field.nullableString(row['Device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': field.nullableString(row['IP Address']),
          'latitude': field.coord(row['Latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': field.coord(row['Longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': parsed.occurredAt,
          'occurredAtUtc': parsed.occurredAt,
          'offerId': field.nullableString(row['Offer ID']),
          'payout': parsed.payout,
          'platform': 'cake',
          'postalCode': field.nullableString(row['Zip']),
          'recordType': 'postback_fact',
          'region': field.nullableString(row['Region (State)']),
          'rejectedAt': null,
          'revenue': field.amount(row['Price Received']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': field.status(row['Conversion Status']),
          'subid': field.nullableString(row['Sub ID']),
          'timezone': null,
          'transactionId': field.nullableString(row['Transaction ID']),
          'ttclid': null
        };
      },
      'occurredAtField': 'Conversion Date',
      'occurredAtNormalizer': CanonicalFieldParser.timestampNormalizers.affiliateMixed,
      'occurredAtReason': 'CAKE: Conversion Date is missing or unparseable',
      'payoutField': 'Price Paid',
      'payoutReason': 'CAKE: Price Paid is missing or unparseable'
    }),
    'detectionSchema': DETECTION_SCHEMA,
    'encode': AdapterEncoders.fields(ENCODE_SPECS),
    'fieldMap': FIELD_MAP,
    'id': 'cake',
    'recordTypes': ['postback_fact']
  };

}
