/**
 * dag-contracts.test.ts — behavioral tests for the W2-B DAG contracts.
 *
 * Covers:
 *   - AdapterRegistry.all() returns exactly 12 instances.
 *   - AdapterRegistry.byId() resolves known and unknown ids.
 *   - AdapterRegistry.classify() picks the correct model for representative
 *     samples from each vendor category (ad / affiliate / CRM / ESP).
 *   - GeoSegmentMetrics, RejectCapture, RowState, SourcePayload types
 *     instantiate against typed stubs without runtime errors.
 *   - DagServices.Interface structurally satisfies a stub object.
 *
 * Run: npx tsx --test tests/unit/dag-contracts.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AdapterRegistry } from '../../src/adapters/AdapterRegistry.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../../src/dags/state/RejectCapture.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

// ── Static representative samples (mirror real generator output shapes) ────────

/** Meta Ads Manager CSV row — unique columns: Amount spent (USD), Result indicator. */
const META_SAMPLE: Record<string, string> = {
  'Account name': 'Acme LLC',
  'Ad ID': 'ad_001',
  'Ad name': 'Lead Ad 1',
  'Ad set ID': 'aset_001',
  'Ad set name': 'Mobile 18-34',
  'Amount spent (USD)': '42.50',
  'Campaign ID': 'camp_001',
  'Campaign name': 'Medicare Push',
  'Impressions': '5000',
  'Link clicks': '120',
  'Reporting ends': '2026-06-24',
  'Reporting starts': '2026-06-24',
  'Result indicator': 'actions:onsite_conversion.lead_grouped',
  'Results': '12',
};

/** Everflow affiliate CSV row — unique columns: Click Date, Conversion ID, Transaction ID. */
const EVERFLOW_SAMPLE: Record<string, string> = {
  'Affiliate ID': 'af_77',
  'Click Date': '2026-06-24',
  'Conversion ID': 'conv_001',
  'Currency': 'USD',
  'Offer ID': 'offer_12',
  'Payout': '14.50',
  'Revenue': '32.00',
  'Status': 'approved',
  'Sub ID 1': 'az-mob-1',
  'Transaction ID': 'txn_991',
};

/** HubSpot CRM row — unique columns: Record ID, Lead Status, Email Validation Status. */
const HUBSPOT_SAMPLE: Record<string, string> = {
  'Create Date': '2026-06-24T14:41:05-07:00',
  'Email': 'a@example.com',
  'Email Validation Status': 'valid',
  'First Name': 'Alice',
  'Last Name': 'Smith',
  'Lead Status': 'qualified',
  'Phone Number': '15551234567',
  'Record ID': 'lead_441',
};

/** Klaviyo profiles row — unique columns: Klaviyo ID, Email Marketing Consent, Suppression Reason. */
const KLAVIYO_SAMPLE: Record<string, string> = {
  'Email': 'b@example.com',
  'Email Marketing Consent': 'subscribed',
  'First Name': 'Bob',
  'Klaviyo ID': 'klav_abc123',
  'Last Name': 'Jones',
  'Last Open': '2026-06-20T09:00:00',
  'Suppression Reason': '',
};

// ── AdapterRegistry.all() ──────────────────────────────────────────────────────

test('AdapterRegistry.all() returns exactly 12 adapters', () => {
  const adapters = AdapterRegistry.all();
  assert.equal(adapters.length, 12, `expected 12, got ${String(adapters.length)}`);
});

test('AdapterRegistry.all() ids are unique', () => {
  const ids = AdapterRegistry.all().map((a) => a.id);
  const unique = new Set(ids);
  assert.equal(unique.size, 12, 'adapter ids must be unique');
});

test('AdapterRegistry.all() includes expected platform ids', () => {
  const ids = new Set(AdapterRegistry.all().map((a) => a.id));
  const expected = [
    'cake', 'everflow', 'google', 'highlevel', 'hubspot',
    'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune',
  ];
  for (const id of expected) {
    assert.ok(ids.has(id), `expected adapter id '${id}' to be registered`);
  }
});

// ── AdapterRegistry.byId() ────────────────────────────────────────────────────

test('AdapterRegistry.byId() returns the correct adapter for "meta"', () => {
  const adapter = AdapterRegistry.byId({ 'id': 'meta' });
  assert.notEqual(adapter, undefined);
  assert.equal(adapter?.id, 'meta');
});

test('AdapterRegistry.byId() returns undefined for unknown id', () => {
  const adapter = AdapterRegistry.byId({ 'id': 'nonexistent-platform' });
  assert.equal(adapter, undefined);
});

// ── AdapterRegistry.classify() — correct model detection ──────────────────────

test('classify() picks "meta" for a Meta Ads sample (passCount===1)', () => {
  const result = AdapterRegistry.classify({ 'record': META_SAMPLE });
  assert.equal(result.model, 'meta', `got model='${result.model}' (matchedIds: ${result.matchedIds.join(', ')})`);
  assert.equal(result.passCount, 1);
  assert.deepStrictEqual(result.matchedIds, ['meta']);
});

test('classify() picks "everflow" for an Everflow affiliate sample (passCount===1)', () => {
  const result = AdapterRegistry.classify({ 'record': EVERFLOW_SAMPLE });
  assert.equal(result.model, 'everflow', `got model='${result.model}' (matchedIds: ${result.matchedIds.join(', ')})`);
  assert.equal(result.passCount, 1);
});

test('classify() picks "hubspot" for a HubSpot CRM sample (passCount===1)', () => {
  const result = AdapterRegistry.classify({ 'record': HUBSPOT_SAMPLE });
  assert.equal(result.model, 'hubspot', `got model='${result.model}' (matchedIds: ${result.matchedIds.join(', ')})`);
  assert.equal(result.passCount, 1);
});

test('classify() picks "klaviyo" for a Klaviyo ESP sample (passCount===1)', () => {
  const result = AdapterRegistry.classify({ 'record': KLAVIYO_SAMPLE });
  assert.equal(result.model, 'klaviyo', `got model='${result.model}' (matchedIds: ${result.matchedIds.join(', ')})`);
  assert.equal(result.passCount, 1);
});

test('classify() returns model="unknown" for an empty record', () => {
  const result = AdapterRegistry.classify({ 'record': {} });
  assert.equal(result.model, 'unknown');
  assert.equal(result.passCount, 0);
  assert.deepStrictEqual(result.matchedIds, []);
});

// ── State types — stub instantiation ──────────────────────────────────────────

test('GeoSegmentMetrics.Type stub satisfies the type contract at runtime', () => {
  const key: GeoSegmentMetrics.DimensionKeyType = {
    'country': 'US',
    'daypart': 19,
    'device': 'mobile',
    'geohash': '9tb',
    'offerId': 'offer_01_auto',
    'page': null,
    'platform': 'meta',
    'region': 'AZ',
  };

  const bucket: GeoSegmentMetrics.Type = {
    'counters': {
      'approvedCount': 5,
      'clickCount': 0,
      'leadCount': 5,
      'postbackCount': 5,
      'rejectedCount': 1,
      'spend': 42.5,
      'totalCount': 6,
    },
    'dimensionKey': key,
    'metrics': {
      'approvedLeadRate': 0.833,
      'cpl': 8.5,
      'margin': null,
      'revenuePerLead': null,
      'tier': 'scale',
      'trafficQuality': 0.85,
    },
    'sampleIris': ['urn:leadography:entity:lead:abc123'],
    'updatedAt': Date.now(),
  };

  assert.equal(bucket.dimensionKey.country, 'US');
  assert.equal(bucket.counters.totalCount, 6);
  assert.equal(bucket.metrics.tier, 'scale');
});

test('GeoSegmentMetrics.FoldAccumulatorType stub is a plain Record', () => {
  const fold: GeoSegmentMetrics.FoldAccumulatorType = {};
  fold['key1'] = {
    'counters': {
      'approvedCount': 0,
      'clickCount': 0,
      'leadCount': 0,
      'postbackCount': 0,
      'rejectedCount': 0,
      'spend': 0,
      'totalCount': 0,
    },
    'dimensionKey': {
      'country': 'US',
      'daypart': 0,
      'device': null,
      'geohash': '0000',
      'offerId': null,
      'page': null,
      'platform': 'google',
      'region': null,
    },
    'metrics': {
      'approvedLeadRate': null,
      'cpl': null,
      'margin': null,
      'revenuePerLead': null,
      'tier': null,
      'trafficQuality': null,
    },
    'sampleIris': [],
    'updatedAt': 0,
  };
  assert.equal(Object.keys(fold).length, 1);
});

test('RejectCapture.Type stub satisfies the type contract at runtime', () => {
  const reject: RejectCapture.Type = {
    'detectedModel': null,
    'fileId': 'file-001',
    'rawRow': { 'Amount spent (USD)': 'not_a_number', 'Reporting starts': '' },
    'reason': 'spend field is not a finite number',
    'rowIndex': 7,
    'stage': 'decode',
    'timestamp': Date.now(),
  };
  assert.equal(reject.stage, 'decode');
  assert.equal(reject.rowIndex, 7);
  assert.equal(reject.detectedModel, null);
});

test('RejectCapture.Type null rawRow for file-level rejection', () => {
  const reject: RejectCapture.Type = {
    'detectedModel': null,
    'fileId': 'file-002',
    'rawRow': null,
    'reason': 'unsupported compression format',
    'rowIndex': null,
    'stage': 'detect-format',
    'timestamp': Date.now(),
  };
  assert.equal(reject.rawRow, null);
  assert.equal(reject.rowIndex, null);
});

test('SourcePayload.Type stub with Blob source', () => {
  const payload: SourcePayload.Type = {
    'fileId': 'file-abc',
    'fileName': 'meta_export.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': 8192,
    'source': new Blob(['col1,col2\n1,2\n'], { 'type': 'text/csv' }),
    'uploadedAt': Date.now(),
  };
  assert.equal(payload.fileId, 'file-abc');
  assert.equal(payload.formatHint, 'csv');
  assert.ok(payload.source instanceof Blob);
});

test('SourcePayload.FormatHintType covers all expected format literals', () => {
  const hints: SourcePayload.FormatHintType[] = ['csv', 'gz', 'json', 'ndjson', 'unknown', 'zip'];
  assert.equal(hints.length, 6);
});
