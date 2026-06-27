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

  const FIELD_MAP: ReadonlyMap<string, string> = new Map([
    ['Ad group', LeadographyIris.adsetNamePred],
    ['Ad group ID', LeadographyIris.adsetIdPred],
    ['Campaign', LeadographyIris.campaignNamePred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['Clicks', LeadographyIris.clicksPred],
    ['Conv. value', LeadographyIris.saleValuePred],
    ['Conversions', LeadographyIris.reportedConversionsPred],
    ['Cost', LeadographyIris.spendPred],
    ['Currency code', LeadographyIris.currencyPred],
    ['Day', LeadographyIris.occurredAtPred],
    ['Impr.', LeadographyIris.impressionsPred]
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
          'city': null,
          'clickId': null,
          'clicks': numFrom({ 'raw': row['Clicks'] }),
          'country': null,
          'currency': currencyFrom({ 'raw': row['Currency code'] }),
          'device': null,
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
          'placement': null,
          'platform': 'google',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': null,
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
      'required': ['Avg. CPC', 'Conv. value', 'Impr.'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;
      return {
        'Ad group': String(record['adsetName'] ?? ''),
        'Ad group ID': String(record['adsetId'] ?? ''),
        'Avg. CPC': '',
        'Campaign': String(record['campaignName'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign state': '',
        'Clicks': String(record['clicks'] ?? ''),
        'Conv. rate': '',
        'Conv. value': '',
        'Conversions': String(record['reportedConversions'] ?? ''),
        'Cost': String(record['spend'] ?? ''),
        'CTR': '',
        'Currency code': String(record['currency'] ?? ''),
        'Day': String(record['occurredAt'] ?? '').substring(0, 10),
        'Impr.': String(record['impressions'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'google',
    'recordTypes': ['spend_fact']
  };

}
