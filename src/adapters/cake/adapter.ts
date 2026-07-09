/**
 * CAKE affiliate postback adapter.
 * Decodes CAKE CSV export rows (postback_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { DecodeDefaults } from '../shared/DecodeDefaults.js';
import { RowEncoder } from '../shared/RowEncoder.js';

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

const STATUS_ENCODE = new Map<string, string>([
  ['approved', 'Approved'],
  ['pending', 'Pending'],
  ['rejected', 'Rejected']
]);

const field = CanonicalFieldParser.scalarNormalizers;

// ── Encode column spec ───────────────────────────────────────────────────────

const ENCODE_COLUMNS: readonly RowEncoder.Column[] = [
  { 'header': 'Affiliate ID', 'key': 'affiliateId' },
  { 'header': 'City', 'key': 'city' },
  { 'header': 'Conversion Date', 'key': 'occurredAt' },
  { 'header': 'Conversion ID', 'key': 'conversionId' },
  {
    'header': 'Conversion Status',
    'key': 'status',
    'transform': (raw) => {
      const statusStr = typeof raw === 'string' ? raw : '';
      return STATUS_ENCODE.get(statusStr) ?? statusStr;
    }
  },
  { 'header': 'Country', 'key': 'country' },
  { 'header': 'Device', 'key': 'device' },
  { 'header': 'IP Address', 'key': 'ip' },
  { 'header': 'Offer ID', 'key': 'offerId' },
  { 'header': 'Price Paid', 'key': 'payout' },
  { 'header': 'Price Received', 'key': 'revenue' },
  { 'header': 'Region (State)', 'key': 'region' },
  { 'header': 'Request Session ID', 'key': 'clickId' },
  { 'header': 'Sub ID', 'key': 'subid' },
  { 'header': 'Transaction ID', 'key': 'transactionId' },
  { 'header': 'Zip', 'key': 'postalCode' }
];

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

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Conversion Date']);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'CAKE: Conversion Date is missing or unparseable' };
      }
      const payout = field.amount(row['Price Paid']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'CAKE: Price Paid is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          ...DecodeDefaults.AFFILIATE_RECORD_NULL_DEFAULTS,
          'affiliateId': field.nullableString(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': null,
          'city': field.nullableString(row['City']),
          'clickId': field.nullableString(row['Request Session ID']),
          'conversionId': field.nullableString(row['Conversion ID']),
          'country': field.nullableString(row['Country']),
          'currency': null,
          'device': field.nullableString(row['Device']),
          'ip': field.nullableString(row['IP Address']),
          'latitude': field.coord(row['Latitude']),
          'longitude': field.coord(row['Longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': field.nullableString(row['Offer ID']),
          'payout': payout,
          'platform': 'cake',
          'postalCode': field.nullableString(row['Zip']),
          'recordType': 'postback_fact',
          'region': field.nullableString(row['Region (State)']),
          'revenue': field.amount(row['Price Received']),
          'status': field.status(row['Conversion Status']),
          'subid': field.nullableString(row['Sub ID']),
          'transactionId': field.nullableString(row['Transaction ID'])
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'cake',
    'recordTypes': ['postback_fact']
  };

}
