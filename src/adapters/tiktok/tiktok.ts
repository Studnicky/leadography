/**
 * TikTok Ads Manager adapter — spend_fact record type.
 *
 * Structural detection schema uses columns unique to TikTok Ads custom report
 * exports ('CTR (%)', 'Cost per conversion', 'CPM'). Field map follows the
 * SIGIL pattern (REQ-ONT-3). Decode edge-guard parses dates from iso_date and
 * us_slash formats; rejects rows where spend or date are unsalvageable
 * (REQ-NORM-2).
 *
 * Wave 2 additions: Country, Region, City, Device, Placement type columns
 * are mapped to canonical geo and device predicates. All five are OPTIONAL
 * (present or null) and do not gate row acceptance.
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

export namespace Tiktok {

  const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const NUMERIC_STRIP_PATTERN = /[^0-9.-]/g;
  const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

  const numFrom = (input: { readonly 'raw': string | undefined }): number | null => {
    const { raw } = input;
    if (raw === undefined || raw === '') {
      return null;
    }
    const stripped = raw.replace(NUMERIC_STRIP_PATTERN, '');
    if (stripped === '' || stripped === '-') {
      return null;
    }
    const n = parseFloat(stripped);
    return Number.isFinite(n) ? n : null;
  };

  const dateFrom = (input: { readonly 'raw': string | undefined }): string | null => {
    const { raw } = input;
    if (raw === undefined || raw === '') {
      return null;
    }
    const t = raw.trim();
    if (ISO_DATE_PATTERN.test(t)) {
      return `${t}T00:00:00.000Z`;
    }
    const m = US_SLASH_PATTERN.exec(t);
    if (m !== null) {
      const mo = m[1];
      const dy = m[2];
      const yr = m[3];
      if (mo !== undefined && dy !== undefined && yr !== undefined) {
        return `${yr}-${mo.padStart(2, '0')}-${dy.padStart(2, '0')}T00:00:00.000Z`;
      }
    }
    return null;
  };

  const strFrom = (input: { readonly 'raw': string | undefined }): string | null => {
    const { raw } = input;
    if (raw === undefined || raw === '') {
      return null;
    }
    return raw;
  };

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Ad group ID', LeadographyIris.adsetIdPred],
    ['Ad group name', LeadographyIris.adsetNamePred],
    ['Ad ID', LeadographyIris.adIdPred],
    ['Ad name', LeadographyIris.adNamePred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['Campaign name', LeadographyIris.campaignNamePred],
    ['City', LeadographyIris.cityPred],
    ['Clicks', LeadographyIris.clicksPred],
    ['Conversions', LeadographyIris.reportedConversionsPred],
    ['Cost', LeadographyIris.spendPred],
    ['Country', LeadographyIris.countryPred],
    ['Date', LeadographyIris.occurredAtPred],
    ['Device', LeadographyIris.devicePred],
    ['Impressions', LeadographyIris.impressionsPred],
    ['Placement type', LeadographyIris.placementPred],
    ['Region', LeadographyIris.regionPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = dateFrom({ 'raw': row['Date'] });
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Date missing or unparseable' };
      }
      const spend = numFrom({ 'raw': row['Cost'] });
      if (spend === null) {
        return { 'ok': false, 'reason': 'Cost missing or unparseable' };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          'accountId': null,
          'adId': strFrom({ 'raw': row['Ad ID'] }),
          'adName': strFrom({ 'raw': row['Ad name'] }),
          'adsetId': strFrom({ 'raw': row['Ad group ID'] }),
          'adsetName': strFrom({ 'raw': row['Ad group name'] }),
          'campaignId': strFrom({ 'raw': row['Campaign ID'] }),
          'campaignName': strFrom({ 'raw': row['Campaign name'] }),
          'city': strFrom({ 'raw': row['City'] }),
          'clickId': null,
          'clicks': numFrom({ 'raw': row['Clicks'] }),
          'country': strFrom({ 'raw': row['Country'] }),
          'currency': null,
          'device': strFrom({ 'raw': row['Device'] }),
          'fbclid': null,
          'gclid': null,
          'impressions': numFrom({ 'raw': row['Impressions'] }),
          'landingPageUrl': null,
          'latitude': null,
          'leadId': null,
          'localHour': null,
          'localWeekday': null,
          'longitude': null,
          'msclkid': null,
          'occurredAt': occurredAt,
          'occurredAtUtc': null,
          'offerId': null,
          'placement': strFrom({ 'raw': row['Placement type'] }),
          'platform': 'tiktok',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': strFrom({ 'raw': row['Region'] }),
          'reportedConversions': numFrom({ 'raw': row['Conversions'] }),
          'sourceFileId': null,
          'sourceRowNumber': null,
          'sourceSystem': null,
          'spend': spend,
          'subid': null,
          'timezone': null,
          'transactionId': null,
          'ttclid': null
        }
      };
    },
    'detectionSchema': {
      'required': ['Cost per conversion', 'CPM', 'CTR (%)'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;
      return {
        'Ad group ID': String(record['adsetId'] ?? ''),
        'Ad group name': String(record['adsetName'] ?? ''),
        'Ad ID': String(record['adId'] ?? ''),
        'Ad name': String(record['adName'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign name': String(record['campaignName'] ?? ''),
        'City': String(record['city'] ?? ''),
        'Clicks': String(record['clicks'] ?? ''),
        'Conversions': String(record['reportedConversions'] ?? ''),
        'Cost': String(record['spend'] ?? ''),
        'Cost per conversion': '',
        'Country': String(record['country'] ?? ''),
        'CPM': '',
        'CTR (%)': '',
        'Date': String(record['occurredAt'] ?? '').substring(0, 10),
        'Device': String(record['device'] ?? ''),
        'Impressions': String(record['impressions'] ?? ''),
        'Placement type': String(record['placement'] ?? ''),
        'Region': String(record['region'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'tiktok',
    'recordTypes': ['spend_fact']
  };

}
