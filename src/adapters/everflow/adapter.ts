/**
 * Everflow affiliate postback adapter.
 * Decodes Everflow CSV export rows (postback_fact / click_fact) into canonical records.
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
  ['Click Date', LeadographyIris.occurredAtPred],
  ['Conversion Date', LeadographyIris.occurredAtPred],
  ['Conversion ID', LeadographyIris.conversionIdPred],
  ['Country', LeadographyIris.countryPred],
  ['Currency', LeadographyIris.currencyPred],
  ['Device', LeadographyIris.devicePred],
  ['IP', LeadographyIris.ipPred],
  ['Latitude', LeadographyIris.latitudePred],
  ['Longitude', LeadographyIris.longitudePred],
  ['Offer ID', LeadographyIris.offerIdPred],
  ['Payout', LeadographyIris.payoutPred],
  ['Region (State)', LeadographyIris.regionPred],
  ['Revenue', LeadographyIris.revenuePred],
  ['Status', LeadographyIris.statusPred],
  ['Sub1', LeadographyIris.campaignIdPred],
  ['Sub2', LeadographyIris.clickIdPred],
  ['Sub3', LeadographyIris.subidPred],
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
  { 'header': 'Country', 'key': 'country' },
  { 'header': 'Currency', 'key': 'currency' },
  { 'header': 'Device', 'key': 'device' },
  { 'header': 'IP', 'key': 'ip' },
  { 'header': 'Offer ID', 'key': 'offerId' },
  { 'header': 'Payout', 'key': 'payout' },
  { 'header': 'Region (State)', 'key': 'region' },
  { 'header': 'Revenue', 'key': 'revenue' },
  {
    'header': 'Status',
    'key': 'status',
    'transform': (raw) => {
      const statusStr = typeof raw === 'string' ? raw : '';
      return STATUS_ENCODE.get(statusStr) ?? statusStr;
    }
  },
  { 'header': 'Sub1', 'key': 'campaignId' },
  { 'header': 'Sub2', 'key': 'clickId' },
  { 'header': 'Sub3', 'key': 'subid' },
  { 'header': 'Transaction ID', 'key': 'transactionId' },
  { 'header': 'Zip', 'key': 'postalCode' }
];

// ── Detection schema ─────────────────────────────────────────────────────────

const DETECTION_SCHEMA: Readonly<Record<string, unknown>> = {
  '$id': 'urn:leadography:detection:everflow',
  'additionalProperties': true,
  'properties': {
    'City': {},
    'Click Date': {},
    'Conversion ID': {},
    'Country': {},
    'Device': {},
    'IP': {},
    'Region (State)': {},
    'Transaction ID': {},
    'Zip': {}
  },
  'required': ['Click Date', 'Conversion ID', 'Transaction ID'],
  'title': 'Everflow detection schema',
  'type': 'object'
} as const;

// ── Namespace export ─────────────────────────────────────────────────────────

export namespace Adapter {

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      // Classify by Conversion Date presence: absent → click_fact; present → postback_fact.
      const conversionDate = row['Conversion Date'];
      const isClickRow = conversionDate === undefined || conversionDate === null || conversionDate === '';

      if (isClickRow) {
        const occurredAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Click Date']);
        if (occurredAt === null) {
          return { 'ok': false, 'reason': 'Everflow: Click Date is missing or unparseable for click row' };
        }
        return {
          'ok': true,
          'recordType': 'click_fact',
          'value': {
            ...DecodeDefaults.AFFILIATE_RECORD_NULL_DEFAULTS,
            'affiliateId': field.nullableString(row['Affiliate ID']),
            'approvedAt': null,
            'campaignId': field.nullableString(row['Sub1']),
            'city': field.nullableString(row['City']),
            'clickId': field.nullableString(row['Sub2']),
            'conversionId': null,
            'country': field.nullableString(row['Country']),
            'currency': field.nullableString(row['Currency']),
            'device': field.nullableString(row['Device']),
            'ip': field.nullableString(row['IP']),
            'latitude': field.coord(row['Latitude']),
            'longitude': field.coord(row['Longitude']),
            'occurredAt': occurredAt,
            'occurredAtUtc': occurredAt,
            'offerId': field.nullableString(row['Offer ID']),
            'payout': null,
            'platform': 'everflow',
            'postalCode': field.nullableString(row['Zip']),
            'recordType': 'click_fact',
            'region': field.nullableString(row['Region (State)']),
            'revenue': null,
            'status': null,
            'subid': field.nullableString(row['Sub3']),
            'transactionId': field.nullableString(row['Transaction ID'])
          }
        };
      }

      // postback_fact path
      const occurredAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(conversionDate);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Everflow: Conversion Date is missing or unparseable' };
      }
      const payout = field.amount(row['Payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'Everflow: Payout is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          ...DecodeDefaults.AFFILIATE_RECORD_NULL_DEFAULTS,
          'affiliateId': field.nullableString(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': field.nullableString(row['Sub1']),
          'city': field.nullableString(row['City']),
          'clickId': field.nullableString(row['Sub2']),
          'conversionId': field.nullableString(row['Conversion ID']),
          'country': field.nullableString(row['Country']),
          'currency': field.nullableString(row['Currency']),
          'device': field.nullableString(row['Device']),
          'ip': field.nullableString(row['IP']),
          'latitude': field.coord(row['Latitude']),
          'longitude': field.coord(row['Longitude']),
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': field.nullableString(row['Offer ID']),
          'payout': payout,
          'platform': 'everflow',
          'postalCode': field.nullableString(row['Zip']),
          'recordType': 'postback_fact',
          'region': field.nullableString(row['Region (State)']),
          'revenue': field.amount(row['Revenue']),
          'status': field.status(row['Status']),
          'subid': field.nullableString(row['Sub3']),
          'transactionId': field.nullableString(row['Transaction ID'])
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => RowEncoder.encode(ENCODE_COLUMNS, input.record),
    'fieldMap': FIELD_MAP,
    'id': 'everflow',
    'recordTypes': ['click_fact', 'postback_fact']
  };

}
