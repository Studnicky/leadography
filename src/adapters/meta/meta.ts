/**
 * Meta Ads Manager adapter — spend_fact record type.
 *
 * Structural detection schema uses columns unique to Meta Ads Manager UI
 * exports. Field map follows the SIGIL pattern (REQ-ONT-3). Decode edge-guard
 * parses dates from iso_date and us_slash formats; rejects rows where spend or
 * date are unsalvageable (REQ-NORM-2).
 *
 * @module
 */

import type { AdapterModule } from '../types/AdapterModule.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

export namespace Meta {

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
    ['Account name', LeadographyIris.accountIdPred],
    ['Ad ID', LeadographyIris.adIdPred],
    ['Ad name', LeadographyIris.adNamePred],
    ['Ad set ID', LeadographyIris.adsetIdPred],
    ['Ad set name', LeadographyIris.adsetNamePred],
    ['Amount spent (USD)', LeadographyIris.spendPred],
    ['Campaign ID', LeadographyIris.campaignIdPred],
    ['Campaign name', LeadographyIris.campaignNamePred],
    ['Impressions', LeadographyIris.impressionsPred],
    ['Link clicks', LeadographyIris.clicksPred],
    ['Reporting ends', LeadographyIris.occurredAtPred],
    ['Reporting starts', LeadographyIris.occurredAtPred],
    ['Result indicator', LeadographyIris.eventNamePred],
    ['Results', LeadographyIris.reportedConversionsPred]
  ]);

  export const adapter: AdapterModule.Type = {
    'decode': (input) => {
      const row = input.row;
      const occurredAt = dateFrom({ 'raw': row['Reporting starts'] });
      if (occurredAt === null) {
        return { 'ok': false, 'reason': 'Reporting starts missing or unparseable' };
      }
      const spend = numFrom({ 'raw': row['Amount spent (USD)'] });
      if (spend === null) {
        return { 'ok': false, 'reason': 'Amount spent (USD) missing or unparseable' };
      }
      return {
        'ok': true,
        'recordType': 'spend_fact',
        'value': {
          'accountId': strFrom({ 'raw': row['Account name'] }),
          'adId': strFrom({ 'raw': row['Ad ID'] }),
          'adName': strFrom({ 'raw': row['Ad name'] }),
          'adsetId': strFrom({ 'raw': row['Ad set ID'] }),
          'adsetName': strFrom({ 'raw': row['Ad set name'] }),
          'campaignId': strFrom({ 'raw': row['Campaign ID'] }),
          'campaignName': strFrom({ 'raw': row['Campaign name'] }),
          'city': null,
          'clickId': null,
          'clicks': numFrom({ 'raw': row['Link clicks'] }),
          'country': null,
          'currency': 'USD',
          'device': null,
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
          'placement': null,
          'platform': 'meta',
          'postalCode': null,
          'publisher': null,
          'recordType': 'spend_fact',
          'region': null,
          'reportedConversions': numFrom({ 'raw': row['Results'] }),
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
      'required': ['Amount spent (USD)', 'Link clicks', 'Result indicator'],
      'type': 'object'
    },
    'encode': (input) => {
      const record = input.record;
      return {
        'Account name': String(record['accountId'] ?? ''),
        'Ad ID': String(record['adId'] ?? ''),
        'Ad name': String(record['adName'] ?? ''),
        'Ad set ID': String(record['adsetId'] ?? ''),
        'Ad set name': String(record['adsetName'] ?? ''),
        'Amount spent (USD)': String(record['spend'] ?? ''),
        'Campaign ID': String(record['campaignId'] ?? ''),
        'Campaign name': String(record['campaignName'] ?? ''),
        'Impressions': String(record['impressions'] ?? ''),
        'Link clicks': String(record['clicks'] ?? ''),
        'Reporting ends': String(record['occurredAt'] ?? '').substring(0, 10),
        'Reporting starts': String(record['occurredAt'] ?? '').substring(0, 10),
        'Result indicator': '',
        'Results': String(record['reportedConversions'] ?? '')
      };
    },
    'fieldMap': FIELD_MAP,
    'id': 'meta',
    'recordTypes': ['spend_fact']
  };

}
