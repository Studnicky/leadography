/**
 * adapters-ad.test.ts — behavioral tests for the four ad-platform adapters.
 *
 * Covers:
 *   - Happy decode: a valid vendor row → ok:true with canonical fields.
 *   - Malformed decode: unsalvageable row → ok:false with a reason string.
 *   - Detection: SchemaValidator.classify over a real generator-format sample
 *     yields passCount===1 on the correct adapter's detectionSchema.
 *
 * Run: npx tsx --test tests/unit/adapters-ad.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Google } from '../../src/adapters/google/google.js';
import { Meta } from '../../src/adapters/meta/meta.js';
import { Taboola } from '../../src/adapters/taboola/taboola.js';
import { Tiktok } from '../../src/adapters/tiktok/tiktok.js';
import { SchemaValidator } from '../../src/coinsort/validators/SchemaValidator.js';

// ── Static representative sample rows ────────────────────────────────────────
// Each row mirrors what the corresponding generator emits (column names and
// value shapes). Values are strings because the pipeline CSV-parses vendor rows
// before handing them to decode; JSON platforms are also stringified here.

const META_ROW = {
  'Account name': 'Acme Lead Gen LLC',
  'Ad ID': 'camp_001_ad1',
  'Ad name': 'Test Campaign — Ad 1',
  'Ad set ID': 'camp_001_as1',
  'Ad set name': 'Test Campaign | 18-34 Mobile',
  'Amount spent (USD)': '123.45',
  'Campaign ID': 'camp_001',
  'Campaign name': 'Test Campaign',
  'CTR (link click-through rate)': '4.50%',
  'Impressions': '10000',
  'Link clicks': '450',
  'Reporting ends': '2026-01-01',
  'Reporting starts': '2026-01-01',
  'Result indicator': 'actions:onsite_conversion.lead_grouped',
  'Results': '45'
};

const GOOGLE_ROW = {
  'Ad group': 'Test Campaign — Exact Match',
  'Ad group ID': 'camp_001_ag1',
  'Avg. CPC': '0.35',
  'Campaign': 'Test Campaign',
  'Campaign ID': 'camp_001',
  'Campaign state': 'enabled',
  'Clicks': '350',
  'Conv. rate': '5.14%',
  'Conv. value': '360.00',
  'Conversions': '18.00',
  'Cost': '122.50',
  'CTR': '2.92%',
  'Currency code': 'USD',
  'Day': '2026-01-01',
  'Impr.': '12000'
};

const TIKTOK_ROW = {
  'Ad group ID': 'camp_001_ag1',
  'Ad group name': 'Test Campaign — Interest Targeting',
  'Ad ID': 'camp_001_ag1_ad1',
  'Ad name': 'Test Campaign | Video A',
  'Campaign ID': 'camp_001',
  'Campaign name': 'Test Campaign',
  'Clicks': '200',
  'Conversions': '12',
  'Cost': '89.50',
  'Cost per conversion': '7.46',
  'CPM': '11.19',
  'CTR (%)': '2.50',
  'Date': '2026-01-01',
  'Impressions': '8000'
};

const TABOOLA_ROW = {
  'campaign': 'camp_001',
  'campaign_name': 'Test Campaign',
  'clicks': '150',
  'cpa': '26.25',
  'cpa_conversions': '2',
  'cpc': '0.3500',
  'ctr': '0.0300',
  'currency': 'USD',
  'date': '2026-01-01 00:00:00.0',
  'impressions': '5000',
  'site': 'msn.com',
  'site_name': 'MSN',
  'spent': '52.50'
};

// ── Shared detection schemas map ──────────────────────────────────────────────

const DETECTION_SCHEMAS = {
  'google': Google.adapter.detectionSchema,
  'meta': Meta.adapter.detectionSchema,
  'taboola': Taboola.adapter.detectionSchema,
  'tiktok': Tiktok.adapter.detectionSchema
};

const validator = SchemaValidator.create();

// ── Meta tests ────────────────────────────────────────────────────────────────

test('Meta: decode valid row returns ok:true', () => {
  const result = Meta.adapter.decode({ 'row': META_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.recordType, 'spend_fact');
    assert.equal(result.value['platform'], 'meta');
    assert.equal(result.value['spend'], 123.45);
    assert.equal(result.value['occurredAt'], '2026-01-01T00:00:00.000Z');
    assert.equal(result.value['clicks'], 450);
    assert.equal(result.value['impressions'], 10000);
    assert.equal(result.value['campaignId'], 'camp_001');
    assert.equal(result.value['currency'], 'USD');
  }
});

test('Meta: decode row missing spend returns ok:false', () => {
  const row = { ...META_ROW, 'Amount spent (USD)': 'N/A' };
  const result = Meta.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
  if (result.ok === false) {
    assert.ok(result.reason.length > 0);
  }
});

test('Meta: decode row missing date returns ok:false', () => {
  const row = { ...META_ROW, 'Reporting starts': undefined };
  const result = Meta.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('Meta: detectionSchema classifies only Meta sample (passCount === 1)', () => {
  const result = validator.classify(META_ROW, DETECTION_SCHEMAS);
  assert.equal(result.passCount, 1);
  assert.ok('meta' in result.pass);
});

// ── Google tests ──────────────────────────────────────────────────────────────

test('Google: decode valid row returns ok:true', () => {
  const result = Google.adapter.decode({ 'row': GOOGLE_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.recordType, 'spend_fact');
    assert.equal(result.value['platform'], 'google');
    assert.equal(result.value['spend'], 122.5);
    assert.equal(result.value['occurredAt'], '2026-01-01T00:00:00.000Z');
    assert.equal(result.value['clicks'], 350);
    assert.equal(result.value['impressions'], 12000);
    assert.equal(result.value['campaignId'], 'camp_001');
    assert.equal(result.value['currency'], 'USD');
  }
});

test('Google: decode totals row (blank Day) returns ok:false', () => {
  const row = { ...GOOGLE_ROW, 'Day': '' };
  const result = Google.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('Google: decode row with unparseable cost returns ok:false', () => {
  const row = { ...GOOGLE_ROW, 'Cost': 'N/A' };
  const result = Google.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('Google: detectionSchema classifies only Google sample (passCount === 1)', () => {
  const result = validator.classify(GOOGLE_ROW, DETECTION_SCHEMAS);
  assert.equal(result.passCount, 1);
  assert.ok('google' in result.pass);
});

// ── TikTok tests ──────────────────────────────────────────────────────────────

test('TikTok: decode valid row returns ok:true', () => {
  const result = Tiktok.adapter.decode({ 'row': TIKTOK_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.recordType, 'spend_fact');
    assert.equal(result.value['platform'], 'tiktok');
    assert.equal(result.value['spend'], 89.5);
    assert.equal(result.value['occurredAt'], '2026-01-01T00:00:00.000Z');
    assert.equal(result.value['clicks'], 200);
    assert.equal(result.value['impressions'], 8000);
    assert.equal(result.value['campaignId'], 'camp_001');
  }
});

test('TikTok: decode row missing cost returns ok:false', () => {
  const row = { ...TIKTOK_ROW, 'Cost': 'not-a-number' };
  const result = Tiktok.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('TikTok: decode row missing date returns ok:false', () => {
  const row = { ...TIKTOK_ROW, 'Date': undefined };
  const result = Tiktok.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('TikTok: detectionSchema classifies only TikTok sample (passCount === 1)', () => {
  const result = validator.classify(TIKTOK_ROW, DETECTION_SCHEMAS);
  assert.equal(result.passCount, 1);
  assert.ok('tiktok' in result.pass);
});

// ── Taboola tests ─────────────────────────────────────────────────────────────

test('Taboola: decode valid row returns ok:true', () => {
  const result = Taboola.adapter.decode({ 'row': TABOOLA_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.recordType, 'spend_fact');
    assert.equal(result.value['platform'], 'taboola');
    assert.equal(result.value['spend'], 52.5);
    assert.equal(result.value['occurredAt'], '2026-01-01T00:00:00.000Z');
    assert.equal(result.value['clicks'], 150);
    assert.equal(result.value['impressions'], 5000);
    assert.equal(result.value['campaignId'], 'camp_001');
    assert.equal(result.value['currency'], 'USD');
    assert.equal(result.value['placement'], 'msn.com');
    assert.equal(result.value['publisher'], 'MSN');
  }
});

test('Taboola: decode row missing spent returns ok:false', () => {
  const row = { ...TABOOLA_ROW, 'spent': 'N/A' };
  const result = Taboola.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('Taboola: decode row with bad date format returns ok:false', () => {
  const row = { ...TABOOLA_ROW, 'date': 'not-a-date' };
  const result = Taboola.adapter.decode({ 'row': row });
  assert.equal(result.ok, false);
});

test('Taboola: detectionSchema classifies only Taboola sample (passCount === 1)', () => {
  const result = validator.classify(TABOOLA_ROW, DETECTION_SCHEMAS);
  assert.equal(result.passCount, 1);
  assert.ok('taboola' in result.pass);
});

// ── Cross-platform isolation check ────────────────────────────────────────────

test('Meta sample does not pass Google or TikTok or Taboola schemas', () => {
  const result = validator.classify(META_ROW, DETECTION_SCHEMAS);
  assert.ok(!('google' in result.pass));
  assert.ok(!('tiktok' in result.pass));
  assert.ok(!('taboola' in result.pass));
});

test('Taboola sample does not pass Meta or Google or TikTok schemas', () => {
  const result = validator.classify(TABOOLA_ROW, DETECTION_SCHEMAS);
  assert.ok(!('meta' in result.pass));
  assert.ok(!('google' in result.pass));
  assert.ok(!('tiktok' in result.pass));
});

// ── US slash date format ──────────────────────────────────────────────────────

test('Meta: us_slash date format is decoded correctly', () => {
  const row = { ...META_ROW, 'Reporting starts': '1/15/2026' };
  const result = Meta.adapter.decode({ 'row': row });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.value['occurredAt'], '2026-01-15T00:00:00.000Z');
  }
});

test('Google: us_slash date format is decoded correctly', () => {
  const row = { ...GOOGLE_ROW, 'Day': '3/7/2026' };
  const result = Google.adapter.decode({ 'row': row });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    assert.equal(result.value['occurredAt'], '2026-03-07T00:00:00.000Z');
  }
});

// ── Encode round-trip sanity ──────────────────────────────────────────────────

test('Meta: encode produces non-empty string map', () => {
  const result = Meta.adapter.decode({ 'row': META_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    const encoded = Meta.adapter.encode({ 'record': result.value });
    assert.ok(typeof encoded['Amount spent (USD)'] === 'string');
    assert.ok(encoded['Amount spent (USD)'].length > 0);
    assert.ok(typeof encoded['Reporting starts'] === 'string');
  }
});

test('Taboola: encode produces non-empty string map', () => {
  const result = Taboola.adapter.decode({ 'row': TABOOLA_ROW });
  assert.equal(result.ok, true);
  if (result.ok === true) {
    const encoded = Taboola.adapter.encode({ 'record': result.value });
    assert.ok(typeof encoded['spent'] === 'string');
    assert.ok(encoded['spent'].length > 0);
  }
});
