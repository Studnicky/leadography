/**
 * CAKE affiliate postback adapter.
 * Decodes CAKE CSV export rows (postback_fact) into canonical records.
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
      const payout = CanonicalFieldParser.amount(row['Price Paid']);
      if (payout === null) {
        return { 'ok': false, 'reason': 'CAKE: Price Paid is missing or unparseable' };
      }
      const approvedAt = CanonicalFieldParser.timestampNormalizers.affiliateMixed(row['Approval Date']);
      return {
        'ok': true,
        'recordType': 'postback_fact',
        'value': {
          'affiliateId': CanonicalFieldParser.nullable(row['Affiliate ID']),
          'approvedAt': approvedAt,
          'campaignId': null,
          'city': CanonicalFieldParser.nullable(row['City']),
          'clickId': CanonicalFieldParser.nullable(row['Request Session ID']),
          'conversionId': CanonicalFieldParser.nullable(row['Conversion ID']),
          'country': CanonicalFieldParser.nullable(row['Country']),
          'currency': null,
          'device': CanonicalFieldParser.nullable(row['Device']),
          'eventName': null,
          'fbclid': null,
          'gclid': null,
          'ip': CanonicalFieldParser.nullable(row['IP Address']),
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
          'platform': 'cake',
          'postalCode': CanonicalFieldParser.nullable(row['Zip']),
          'recordType': 'postback_fact',
          'region': CanonicalFieldParser.nullable(row['Region (State)']),
          'rejectedAt': null,
          'revenue': CanonicalFieldParser.amount(row['Price Received']),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'status': CanonicalFieldParser.status(row['Conversion Status']),
          'subid': CanonicalFieldParser.nullable(row['Sub ID']),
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
        'Conversion Status': STATUS_ENCODE.get(statusStr) ?? statusStr,
        'Country': String(r['country'] ?? ''),
        'Device': String(r['device'] ?? ''),
        'IP Address': String(r['ip'] ?? ''),
        'Offer ID': String(r['offerId'] ?? ''),
        'Price Paid': String(r['payout'] ?? ''),
        'Price Received': String(r['revenue'] ?? ''),
        'Region (State)': String(r['region'] ?? ''),
        'Request Session ID': String(r['clickId'] ?? ''),
        'Sub ID': String(r['subid'] ?? ''),
        'Transaction ID': String(r['transactionId'] ?? ''),
        'Zip': String(r['postalCode'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'cake',
    'recordTypes': ['postback_fact']
  };

}
