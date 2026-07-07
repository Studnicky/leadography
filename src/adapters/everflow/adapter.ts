/**
 * Everflow affiliate postback adapter.
 * Decodes Everflow CSV export rows (postback_fact / click_fact) into canonical records.
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';
import { LeadographyIris } from '../../ontology/LeadographyIris.js';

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
            'affiliateId': CanonicalFieldParser.nullable(row['Affiliate ID']),
            'approvedAt': null,
            'campaignId': CanonicalFieldParser.nullable(row['Sub1']),
            'city': CanonicalFieldParser.nullable(row['City']),
            'clickId': CanonicalFieldParser.nullable(row['Sub2']),
            'conversionId': null,
            'country': CanonicalFieldParser.nullable(row['Country']),
            'currency': CanonicalFieldParser.nullable(row['Currency']),
            'device': CanonicalFieldParser.nullable(row['Device']),
            'eventName': null,
            'fbclid': null,
            'gclid': null,
            'ip': CanonicalFieldParser.nullable(row['IP']),
            'latitude': CanonicalFieldParser.coord(row['Latitude']),
            'leadId': null,
            'localHour': null,
            'localWeekday': null,
            'longitude': CanonicalFieldParser.coord(row['Longitude']),
            'margin': null,
            'msclkid': null,
            'occurredAt': occurredAt,
            'occurredAtUtc': occurredAt,
            'offerId': CanonicalFieldParser.nullable(row['Offer ID']),
            'payout': null,
            'platform': 'everflow',
            'postalCode': CanonicalFieldParser.nullable(row['Zip']),
            'recordType': 'click_fact',
            'region': CanonicalFieldParser.nullable(row['Region (State)']),
            'rejectedAt': null,
            'revenue': null,
            'sourceFileId': null,
            'sourceRowNumber': null,
            'sourceSystem': null,
            'status': null,
            'subid': CanonicalFieldParser.nullable(row['Sub3']),
            'timezone': null,
            'transactionId': CanonicalFieldParser.nullable(row['Transaction ID']),
            'ttclid': null
          }
        };
      }

      // postback_fact path
      const occurredAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(conversionDate);
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Everflow: Conversion Date is missing or unparseable' };
      }
      const payout = CanonicalFieldParser.amount(row['Payout']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'Everflow: Payout is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': CanonicalFieldParser.nullable(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': CanonicalFieldParser.nullable(row['Sub1']),
          'city': CanonicalFieldParser.nullable(row['City']),
          'clickId': CanonicalFieldParser.nullable(row['Sub2']),
          'conversionId': CanonicalFieldParser.nullable(row['Conversion ID']),
          'country': CanonicalFieldParser.nullable(row['Country']),
          'currency': CanonicalFieldParser.nullable(row['Currency']),
          'device': CanonicalFieldParser.nullable(row['Device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': CanonicalFieldParser.nullable(row['IP']),
          'latitude': CanonicalFieldParser.coord(row['Latitude']),
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': CanonicalFieldParser.coord(row['Longitude']),
          'margin': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': occurredAt,
          'offerId': CanonicalFieldParser.nullable(row['Offer ID']),
          'payout': payout,
          'platform': 'everflow',
          'postalCode': CanonicalFieldParser.nullable(row['Zip']),
          'recordType': 'postback_fact',
          'region': CanonicalFieldParser.nullable(row['Region (State)']),
          'rejectedAt': null,
          'revenue': CanonicalFieldParser.amount(row['Revenue']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': CanonicalFieldParser.status(row['Status']),
          'subid': CanonicalFieldParser.nullable(row['Sub3']),
          'timezone': null,
          'transactionId': CanonicalFieldParser.nullable(row['Transaction ID']),
          'ttclid': null
        }
      };
    },
    'detectionSchema': DETECTION_SCHEMA,
    'encode': (input) => {
      const r = input.record;
      const rawStatus = r['status'];
      const statusStr = typeof rawStatus === 'string' ? rawStatus : '';
      return {
        'Affiliate ID': String(r['affiliateId'] ?? ''),
        'City': String(r['city'] ?? ''),
        'Conversion Date': String(r['occurredAt'] ?? ''),
        'Conversion ID': String(r['conversionId'] ?? ''),
        'Country': String(r['country'] ?? ''),
        'Currency': String(r['currency'] ?? ''),
        'Device': String(r['device'] ?? ''),
        'IP': String(r['ip'] ?? ''),
        'Offer ID': String(r['offerId'] ?? ''),
        'Payout': String(r['payout'] ?? ''),
        'Region (State)': String(r['region'] ?? ''),
        'Revenue': String(r['revenue'] ?? ''),
        'Status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Sub1': String(r['campaignId'] ?? ''),
        'Sub2': String(r['clickId'] ?? ''),
        'Sub3': String(r['subid'] ?? ''),
        'Transaction ID': String(r['transactionId'] ?? ''),
        'Zip': String(r['postalCode'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'everflow',
    'recordTypes': ['click_fact', 'postback_fact']
  };

}
