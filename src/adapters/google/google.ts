/**
 * Google Ads adapter — spend_fact record type.
 *
 * Structural detection schema uses columns unique to Google Ads UI CSV exports
 * ('Impr.', 'Avg. CPC', 'Conv. value'). Field map follows the SIGIL pattern
 * (REQ-ONT-3). Decode edge-guard rejects totals rows (blank Day column) and
 * rows where spend or date are unsalvageable (REQ-NORM-2).
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

export namespace Google {

  const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const NUMERIC_STRIP_PATTERN = /[^0-9.-]/g;
  const US_SLASH_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
  const VALID_CURRENCIES = new Set(['AUD', 'CAD', 'CHF', 'DKK', 'EUR', 'GBP', 'NOK', 'NZD', 'SEK', 'USD']);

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

  const currencyFrom = (input: { readonly 'raw': string | undefined }): string | null => {
    const { raw } = input;
    if (raw === undefined || raw === '') {
      return null;
    }
    const upper = raw.trim().toUpperCase();
    return VALID_CURRENCIES.has(upper) ? upper : null;
  };

  /**
   * Decode Google-capitalized device label ('Mobile'/'Desktop'/'Tablet') to
   * canonical lowercase ('mobile'/'desktop'/'tablet'). Returns null for
   * unrecognised or absent values.
   */
  const deviceFrom = (input: { readonly 'raw': string | undefined }): string | null => {
    const { raw } = input;
    if (raw === undefined || raw === '') {
      return null;
    }
    const t = raw.trim();
    if (t === 'Mobile') {
      return 'mobile';
    }
    if (t === 'Desktop') {
      return 'desktop';
    }
    if (t === 'Tablet') {
      return 'tablet';
    }
    return null;
  };

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Ad group', LeadographyIris.adsetNamePred],
    ['Ad group ID', LeadographyIris.adsetIdPred],
    ['Campaign', LeadographyIris.campaignNamePred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['City', LeadographyIris.cityPred],
    ['Clicks', LeadographyIris.clicksPred],
    ['Conv. value', LeadographyIris.saleValuePred],
    ['Conversions', LeadographyIris.reportedConversionsPred],
    ['Cost', LeadographyIris.spendPred],
    ['Country/Territory', LeadographyIris.countryPred],
    ['Currency code', LeadographyIris.currencyPred],
    ['Day', LeadographyIris.occurredAtPred],
    ['Device', LeadographyIris.devicePred],
    ['Impr.', LeadographyIris.impressionsPred],
    ['Placement', LeadographyIris.placementPred],
    ['Region', LeadographyIris.regionPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = dateFrom({ 'raw': row['Day'] });
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Day missing or unparseable' };
      }
      const spend = numFrom({ 'raw': row['Cost'] });
      if (spend === null) {
        return { 'ok': false, 'reason': 'Cost missing or unparseable' };
      }

      // Metro area (DMA) decoded but not mapped — no SpendEntity metro field;
      // city+region suffice for geo resolution.

      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          'accountId': null,
          'adId': null,
          'adName': null,
          'adsetId': strFrom({ 'raw': row['Ad group ID'] }),
          'adsetName': strFrom({ 'raw': row['Ad group'] }),
          'campaignId': strFrom({ 'raw': row['Campaign ID'] }),
          'campaignName': strFrom({ 'raw': row['Campaign'] }),
          'city': strFrom({ 'raw': row['City'] }),
          'clickId': null,
          'clicks': numFrom({ 'raw': row['Clicks'] }),
          'country': strFrom({ 'raw': row['Country/Territory'] }),
          'currency': currencyFrom({ 'raw': row['Currency code'] }),
          'device': deviceFrom({ 'raw': row['Device'] }),
          'fbclid': null,
          'gclid': null,
          'impressions': numFrom({ 'raw': row['Impr.'] }),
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
          'placement': strFrom({ 'raw': row['Placement'] }),
          'platform': 'google',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': strFrom({ 'raw': row['Region'] }),
          'reportedConversions': numFrom({ 'raw': row['Conversions'] }),
          'saleValue': numFrom({ 'raw': row['Conv. value'] }),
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
      'required': ['Avg. CPC', 'Conv. value', 'Impr.'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;

      // Reverse canonical device to Google-capitalized label
      const deviceRaw = record['device'];
      let deviceEncoded: string;
      if (deviceRaw === 'mobile') {
        deviceEncoded = 'Mobile';
      } else if (deviceRaw === 'desktop') {
        deviceEncoded = 'Desktop';
      } else if (deviceRaw === 'tablet') {
        deviceEncoded = 'Tablet';
      } else {
        deviceEncoded = '';
      }

      return {
        'Ad group': String(record['adsetName'] ?? ''),
        'Ad group ID': String(record['adsetId'] ?? ''),
        'Avg. CPC': '',
        'Campaign': String(record['campaignName'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign state': '',
        'City': String(record['city'] ?? ''),
        'Clicks': String(record['clicks'] ?? ''),
        'Conv. rate': '',
        'Conv. value': String(record['saleValue'] ?? ''),
        'Conversions': String(record['reportedConversions'] ?? ''),
        'Cost': String(record['spend'] ?? ''),
        'Country/Territory': String(record['country'] ?? ''),
        'CTR': '',
        'Currency code': String(record['currency'] ?? ''),
        'Day': String(record['occurredAt'] ?? '').substring(0, 10),
        'Device': deviceEncoded,
        'Impr.': String(record['impressions'] ?? ''),
        'Metro area (DMA)': '',
        'Placement': String(record['placement'] ?? ''),
        'Region': String(record['region'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'google',
    'recordTypes': ['spend_fact']
  };

}
