/**
 * adapters-affiliate.test.ts — behavioral tests for the four affiliate postback adapters.
 * Covers: detection schema structure, decode happy path, status vocab mapping,
 * rejection of unsalvageable rows, RedTrack click_fact, encode round-trip,
 * and fieldMap presence.
 *
 * Run: npx tsx --test tests/unit/adapters-affiliate.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Adapter as Cake } from '../../src/adapters/cake/adapter.js';
import { Adapter as Everflow } from '../../src/adapters/everflow/adapter.js';
import { Adapter as Redtrack } from '../../src/adapters/redtrack/adapter.js';
import { Adapter as Tune } from '../../src/adapters/tune/adapter.js';

// ── Detection schema structure ────────────────────────────────────────────────

test('Everflow: detectionSchema has non-empty required array and correct id', () => {
  const schema = Everflow.adapter.detectionSchema;
  const required = schema['required'];
  assert.ok(Array.isArray(required) && required.length > 0);
  assert.equal(Everflow.adapter.id, 'everflow');
});

test('TUNE: detectionSchema has non-empty required array and correct id', () => {
  const schema = Tune.adapter.detectionSchema;
  const required = schema['required'];
  assert.ok(Array.isArray(required) && required.length > 0);
  assert.equal(Tune.adapter.id, 'tune');
});

test('CAKE: detectionSchema has non-empty required array and correct id', () => {
  const schema = Cake.adapter.detectionSchema;
  const required = schema['required'];
  assert.ok(Array.isArray(required) && required.length > 0);
  assert.equal(Cake.adapter.id, 'cake');
});

test('RedTrack: detectionSchema has non-empty required array and correct id', () => {
  const schema = Redtrack.adapter.detectionSchema;
  const required = schema['required'];
  assert.ok(Array.isArray(required) && required.length > 0);
  assert.equal(Redtrack.adapter.id, 'redtrack');
});

// ── Decode happy path ─────────────────────────────────────────────────────────

test('Everflow: decode postback_fact row returns canonical record', () => {
  const row = {
    'Affiliate': 'MediaBridge LLC',
    'Affiliate ID': '1234',
    'Click Date': '2026-06-24T10:00:00Z',
    'Conversion Date': '2026-06-24T18:42:11Z',
    'Conversion ID': 'ev_1234567',
    'Currency': 'USD',
    'Offer': 'Auto Insurance',
    'Offer ID': 'offer_01_auto',
    'Payout': '14.50',
    'Revenue': '32.00',
    'Status': 'Approved',
    'Sub1': 'cmp_123',
    'Sub2': 'clk_1921',
    'Sub3': 'az-mob-1',
    'Sub4': undefined,
    'Sub5': undefined,
    'Transaction ID': 'txn_991'
  };
  const out = Everflow.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.recordType, 'postback_fact');
    assert.equal(out.value['platform'], 'everflow');
    assert.equal(out.value['status'], 'approved');
    assert.equal(out.value['payout'], 14.5);
    assert.equal(out.value['transactionId'], 'txn_991');
    assert.equal(out.value['campaignId'], 'cmp_123');
    assert.equal(out.value['clickId'], 'clk_1921');
    assert.equal(out.value['subid'], 'az-mob-1');
  }
});

test('TUNE: decode postback_fact row returns canonical record', () => {
  const row = {
    'Stat.advertiser_sub': 'cmp_tune_77',
    'Stat.aff_sub': 'clk_tune_99',
    'Stat.aff_sub2': 'sub_tune_01',
    'Stat.affiliate_id': '5678',
    'Stat.affiliate_info1': 'txn_tune_42',
    'Stat.conversion_status': 'approved',
    'Stat.currency': 'USD',
    'Stat.datetime': '2026-06-24 14:30:00',
    'Stat.offer_id': 'offer_tune_88',
    'Stat.payout': '9.75',
    'Stat.revenue': '20.00'
  };
  const out = Tune.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.recordType, 'postback_fact');
    assert.equal(out.value['platform'], 'tune');
    assert.equal(out.value['status'], 'approved');
    assert.equal(out.value['payout'], 9.75);
    assert.equal(out.value['transactionId'], 'txn_tune_42');
    assert.equal(out.value['affiliateId'], '5678');
    assert.equal(out.value['campaignId'], 'cmp_tune_77');
  }
});

test('CAKE: decode postback_fact row returns canonical record', () => {
  const row = {
    'Affiliate ID': '9012',
    'Affiliate Name': 'LeadFlow Inc',
    'Conversion Date': '2026-06-24T20:00:00Z',
    'Conversion ID': 'cake_conv_55',
    'Conversion Status': 'Approved',
    'Disposition': 'sale',
    'Offer ID': 'offer_cake_33',
    'Offer Name': 'Home Warranty',
    'Price Paid': '18.00',
    'Price Received': '40.00',
    'Request Date': '2026-06-24T19:50:00Z',
    'Request Session ID': 'sess_cake_01',
    'Sub ID': 'sub_cake_x',
    'Transaction ID': 'txn_cake_77'
  };
  const out = Cake.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.recordType, 'postback_fact');
    assert.equal(out.value['platform'], 'cake');
    assert.equal(out.value['status'], 'approved');
    assert.equal(out.value['payout'], 18);
    assert.equal(out.value['transactionId'], 'txn_cake_77');
    assert.equal(out.value['clickId'], 'sess_cake_01');
    assert.equal(out.value['subid'], 'sub_cake_x');
  }
});

test('RedTrack: decode conversion (postback_fact) row returns canonical record', () => {
  const row = {
    'campaign': 'Auto Leads Q2',
    'campaign_id': 'cmp_rt_99',
    'clickid': 'clk_rt_555',
    'country': 'US',
    'datetime': '2026-06-24T16:00:00Z',
    'device': 'mobile',
    'ip': '1.2.3.4',
    'offer': 'Auto Insurance',
    'offer_id': 'offer_rt_11',
    'os': 'iOS',
    'payout': '12.50',
    'revenue': '28.00',
    'source': 'src_rt_01',
    'status': 'APPROVED',
    'sub1': 'src_rt_01',
    'sub2': '',
    'sub3': '',
    'type': 'conversion'
  };
  const out = Redtrack.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.recordType, 'postback_fact');
    assert.equal(out.value['platform'], 'redtrack');
    assert.equal(out.value['status'], 'approved');
    assert.equal(out.value['payout'], 12.5);
    assert.equal(out.value['campaignId'], 'cmp_rt_99');
    assert.equal(out.value['clickId'], 'clk_rt_555');
    assert.equal(out.value['country'], 'US');
  }
});

// ── Status vocab mapping ──────────────────────────────────────────────────────

test('Everflow: mixed-case status "APPROVED" maps to "approved"', () => {
  const row = {
    'Conversion Date': '2026-06-24T18:42:11Z',
    'Conversion ID': 'ev_x',
    'Payout': '5.00',
    'Status': 'APPROVED',
    'Transaction ID': 'txn_x'
  };
  const out = Everflow.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.value['status'], 'approved');
  }
});

test('TUNE: chaos-cased status "aPpRoVeD" maps to "approved"', () => {
  const row = {
    'Stat.conversion_status': 'aPpRoVeD',
    'Stat.datetime': '2026-06-24 10:00:00',
    'Stat.payout': '7.00'
  };
  const out = Tune.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.value['status'], 'approved');
  }
});

test('CAKE: status "Rejected" maps to "rejected"', () => {
  const row = {
    'Conversion Date': '2026-06-24T12:00:00Z',
    'Conversion Status': 'Rejected',
    'Price Paid': '10.00',
    'Request Date': '2026-06-24T11:55:00Z'
  };
  const out = Cake.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.value['status'], 'rejected');
  }
});

test('RedTrack: status "DECLINED" maps to "rejected"', () => {
  const row = {
    'campaign_id': 'cmp_x',
    'clickid': 'clk_x',
    'datetime': '2026-06-24T10:00:00Z',
    'payout': '5.00',
    'status': 'DECLINED',
    'type': 'conversion'
  };
  const out = Redtrack.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.value['status'], 'rejected');
  }
});

// ── Reject unsalvageable rows ─────────────────────────────────────────────────

test('Everflow: unparseable payout returns ok:false', () => {
  const row = {
    'Conversion Date': '2026-06-24T18:42:11Z',
    'Conversion ID': 'ev_x',
    'Payout': 'garbage_text',
    'Status': 'Approved',
    'Transaction ID': 'txn_x'
  };
  const out = Everflow.adapter.decode({ 'row': row });
  assert.equal(out.ok, false);
});

test('Everflow: invalid date returns ok:false', () => {
  const row = {
    'Conversion Date': 'not-a-date',
    'Conversion ID': 'ev_x',
    'Payout': '10.00',
    'Status': 'Approved',
    'Transaction ID': 'txn_x'
  };
  const out = Everflow.adapter.decode({ 'row': row });
  assert.equal(out.ok, false);
});

// ── RedTrack click_fact row ───────────────────────────────────────────────────

test('RedTrack: click row produces click_fact with null payout', () => {
  const row = {
    'campaign': 'Auto Leads Q2',
    'campaign_id': 'cmp_rt_99',
    'clickid': 'clk_rt_click_01',
    'country': 'US',
    'datetime': '2026-06-24T09:00:00Z',
    'device': 'desktop',
    'ip': '10.0.0.1',
    'offer': 'Auto Insurance',
    'offer_id': 'offer_rt_11',
    'os': 'Windows',
    'payout': '',
    'revenue': '',
    'source': 'src_rt_click',
    'status': '',
    'sub1': 'src_rt_click',
    'sub2': '',
    'sub3': '',
    'type': 'click'
  };
  const out = Redtrack.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.recordType, 'click_fact');
    assert.equal(out.value['payout'], null);
    assert.equal(out.value['device'], 'desktop');
    assert.equal(out.value['ip'], '10.0.0.1');
  }
});

// ── Encode round-trip ─────────────────────────────────────────────────────────

test('Everflow: encode(decode(row).value) restores key vendor fields', () => {
  const row = {
    'Affiliate ID': '1234',
    'Click Date': '2026-06-24T10:00:00Z',
    'Conversion Date': '2026-06-24T18:42:11Z',
    'Conversion ID': 'ev_rt_01',
    'Currency': 'USD',
    'Offer ID': 'offer_01',
    'Payout': '14.50',
    'Revenue': '32.00',
    'Status': 'Approved',
    'Sub1': 'cmp_123',
    'Sub2': 'clk_999',
    'Sub3': 'sub_abc',
    'Transaction ID': 'txn_round_01'
  };
  const out = Everflow.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    const encoded = Everflow.adapter.encode({ 'record': out.value });
    assert.equal(encoded['Status'], 'Approved');
    assert.equal(encoded['Payout'], '14.5');
    assert.equal(encoded['Transaction ID'], 'txn_round_01');
    assert.equal(encoded['Sub1'], 'cmp_123');
  }
});

test('RedTrack: encode restores type field correctly for conversion row', () => {
  const row = {
    'campaign_id': 'cmp_rt_01',
    'clickid': 'clk_rt_01',
    'datetime': '2026-06-24T12:00:00Z',
    'payout': '8.00',
    'status': 'APPROVED',
    'type': 'conversion'
  };
  const out = Redtrack.adapter.decode({ 'row': row });
  assert.equal(out.ok, true);
  if (out.ok) {
    const encoded = Redtrack.adapter.encode({ 'record': out.value });
    assert.equal(encoded['type'], 'conversion');
    assert.equal(encoded['status'], 'APPROVED');
    assert.equal(encoded['payout'], '8');
  }
});

// ── fieldMap has entries ──────────────────────────────────────────────────────

test('all adapters have non-empty fieldMap', () => {
  assert.ok(Everflow.adapter.fieldMap.size > 0);
  assert.ok(Tune.adapter.fieldMap.size > 0);
  assert.ok(Cake.adapter.fieldMap.size > 0);
  assert.ok(Redtrack.adapter.fieldMap.size > 0);
});
