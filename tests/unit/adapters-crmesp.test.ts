/**
 * adapters-crmesp.test.ts — behavioral tests for the CRM/ESP adapter set.
 *
 * Covers:
 *   - detectionSchema disambiguates each vendor (passCount === 1 per platform)
 *   - decode happy path: canonical record shape, recordType correct
 *   - decode boolean normalization: TRUE/true/yes/1 all → true
 *   - decode rejection: unsalvageable rows return ok:false, never throw
 *   - decode null-marking: missing optional fields → null, not absent keys
 *   - encode round-trip: produces Record<string, string>
 *
 * Run: npx tsx --test tests/unit/adapters-crmesp.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SchemaValidator } from '../../src/coinsort/validators/SchemaValidator.js';
import { Highlevel } from '../../src/adapters/highlevel/highlevel.js';
import { Hubspot } from '../../src/adapters/hubspot/hubspot.js';
import { Klaviyo } from '../../src/adapters/klaviyo/klaviyo.js';
import { Mailchimp } from '../../src/adapters/mailchimp/mailchimp.js';

// ── Sample rows ───────────────────────────────────────────────────────────────
// Constructed to match the shapes the generators emit (real column names).

const HUBSPOT_ROW: Record<string, string> = {
  'City': 'Phoenix',
  'Contact owner': 'alex.morgan@company.com',
  'Country/Region': 'US',
  'Create Date': '2026-06-24T21:30:00Z',
  'Deal Value': '120.00',
  'Duplicate Contact': 'FALSE',
  'Email': 'john.smith42@gmail.com',
  'Email Validation Status': 'TRUE',
  'fbclid': 'fb_abc123',
  'First Name': 'John',
  'gclid': '',
  'Last Name': 'Smith',
  'Latitude': '33.46',
  'Lead Quality': 'high',
  'Lead Status': 'QUALIFIED',
  'Lifecycle Stage': 'salesqualifiedlead',
  'Longitude': '-112.06',
  'Original Traffic Source': 'PAID_SOCIAL',
  'Original Traffic Source Drill-Down 1': 'Arizona Medicare Push',
  'Phone Number': '(480) 555-1234',
  'Phone Validation Status': 'true',
  'Postal Code': '85004',
  'Record ID': '1000042',
  'State/Region': 'AZ'
};

const HIGHLEVEL_ROW: Record<string, string> = {
  'Attribution Source': 'Facebook',
  'City': 'Phoenix',
  'Contact Id': '00290029-abcd-4f2a-9012-1234567890ab',
  'Country': 'US',
  'Created': '2026-06-24T21:30:00Z',
  'DND': 'false',
  'Email': 'mary.johnson88@yahoo.com',
  'Email Valid': 'yes',
  'First Name': 'Mary',
  'Last Name': 'Johnson',
  'Latitude': '33.47',
  'Lead Value': '88.50',
  'Longitude': '-112.05',
  'Phone': '(602) 555-9988',
  'Phone Valid': '1',
  'Pipeline Stage': 'Won',
  'Postal Code': '85001',
  'Source': 'Facebook',
  'State': 'AZ',
  'Tags': 'medicare;az;mobile;paid'
};

const KLAVIYO_ROW: Record<string, string> = {
  'City': 'Phoenix',
  'Country': 'US',
  'Email': 'sarah.wilson77@outlook.com',
  'Email Marketing Consent': 'SUBSCRIBED',
  'First Name': 'Sarah',
  'Historic Number of Opens': '14',
  'Klaviyo ID': 'K001A8F2C3',
  'Last Click': '2026-06-24T22:00:00Z',
  'Last Name': 'Wilson',
  'Last Open': '2026-06-24T21:45:00Z',
  'Phone Number': '+14805556677',
  'Region': 'AZ',
  'SMS Marketing Consent': 'SUBSCRIBED',
  'Suppressed': 'false',
  'Suppression Reason': '',
  'Zip': '85006'
};

const MAILCHIMP_ROW: Record<string, string> = {
  'CAMPAIGN_TITLE': 'Arizona Medicare Push',
  'CC': 'US',
  'CONFIRM_TIME': '2026-06-24T21:35:00Z',
  'Email Address': 'thomas.davis55@hotmail.com',
  'First Name': 'Thomas',
  'GMTOFF': '-7',
  'LAST_CHANGED': '2026-06-25T00:00:00Z',
  'Last Name': 'Davis',
  'LATITUDE': '33.45',
  'LONGITUDE': '-112.07',
  'MEMBER_RATING': '4',
  'OPTIN_TIME': '2026-06-24T21:30:00Z',
  'REGION': 'AZ',
  'TAGS': 'offer-1, AZ',
  'TIMEZONE': 'America/Phoenix',
  'UNSUB_REASON': '',
  'UNSUB_TIME': ''
};

// ── Detection disambiguation ──────────────────────────────────────────────────

test('detectionSchema — HubSpot row matches only HubSpot', () => {
  const validator = SchemaValidator.create();
  const schemas = {
    'highlevel': Highlevel.adapter.detectionSchema,
    'hubspot': Hubspot.adapter.detectionSchema,
    'klaviyo': Klaviyo.adapter.detectionSchema,
    'mailchimp': Mailchimp.adapter.detectionSchema
  };
  const result = validator.classify(HUBSPOT_ROW, schemas);
  assert.equal(result.passCount, 1, `Expected passCount 1, got ${result.passCount}`);
  assert.ok('hubspot' in result.pass, 'hubspot should be in pass bucket');
});

test('detectionSchema — HighLevel row matches only HighLevel', () => {
  const validator = SchemaValidator.create();
  const schemas = {
    'highlevel': Highlevel.adapter.detectionSchema,
    'hubspot': Hubspot.adapter.detectionSchema,
    'klaviyo': Klaviyo.adapter.detectionSchema,
    'mailchimp': Mailchimp.adapter.detectionSchema
  };
  const result = validator.classify(HIGHLEVEL_ROW, schemas);
  assert.equal(result.passCount, 1, `Expected passCount 1, got ${result.passCount}`);
  assert.ok('highlevel' in result.pass, 'highlevel should be in pass bucket');
});

test('detectionSchema — Klaviyo row matches only Klaviyo', () => {
  const validator = SchemaValidator.create();
  const schemas = {
    'highlevel': Highlevel.adapter.detectionSchema,
    'hubspot': Hubspot.adapter.detectionSchema,
    'klaviyo': Klaviyo.adapter.detectionSchema,
    'mailchimp': Mailchimp.adapter.detectionSchema
  };
  const result = validator.classify(KLAVIYO_ROW, schemas);
  assert.equal(result.passCount, 1, `Expected passCount 1, got ${result.passCount}`);
  assert.ok('klaviyo' in result.pass, 'klaviyo should be in pass bucket');
});

test('detectionSchema — Mailchimp row matches only Mailchimp', () => {
  const validator = SchemaValidator.create();
  const schemas = {
    'highlevel': Highlevel.adapter.detectionSchema,
    'hubspot': Hubspot.adapter.detectionSchema,
    'klaviyo': Klaviyo.adapter.detectionSchema,
    'mailchimp': Mailchimp.adapter.detectionSchema
  };
  const result = validator.classify(MAILCHIMP_ROW, schemas);
  assert.equal(result.passCount, 1, `Expected passCount 1, got ${result.passCount}`);
  assert.ok('mailchimp' in result.pass, 'mailchimp should be in pass bucket');
});

// ── HubSpot decode ────────────────────────────────────────────────────────────

test('Hubspot.adapter.decode — happy path: lead_fact with correct fields', () => {
  const outcome = Hubspot.adapter.decode({ 'row': HUBSPOT_ROW });
  assert.ok(outcome.ok, 'Expected ok:true');
  assert.equal(outcome.recordType, 'lead_fact');
  const v = outcome.value;
  assert.equal(v['email'], 'john.smith42@gmail.com');
  assert.equal(v['leadId'], '1000042');
  assert.equal(v['status'], 'qualified');
  assert.equal(v['qualityStatus'], 'approved');
  assert.equal(v['emailValid'], true);
  assert.equal(v['phoneValid'], true);
  assert.equal(v['duplicateFlag'], false);
  assert.equal(v['platform'], 'hubspot');
  assert.equal(v['recordType'], 'lead_fact');
  assert.equal(v['country'], 'US');
  assert.equal(v['region'], 'AZ');
  assert.equal(v['city'], 'Phoenix');
  assert.equal(v['latitude'], 33.46);
  assert.equal(v['longitude'], -112.06);
});

test('Hubspot.adapter.decode — boolean normalization: TRUE/true/yes/1 all decode to true', () => {
  const variants = ['TRUE', 'true', 'yes', '1'] as const;
  for (const v of variants) {
    const row = { ...HUBSPOT_ROW, 'Email Validation Status': v, 'Phone Validation Status': v };
    const outcome = Hubspot.adapter.decode({ 'row': row });
    assert.ok(outcome.ok);
    assert.equal(outcome.value['emailValid'], true, `${v} should decode to true`);
  }
});

test('Hubspot.adapter.decode — boolean normalization: FALSE/false/no/0 all decode to false', () => {
  const variants = ['FALSE', 'false', 'no', '0'] as const;
  for (const v of variants) {
    const row = { ...HUBSPOT_ROW, 'Email Validation Status': v };
    const outcome = Hubspot.adapter.decode({ 'row': row });
    assert.ok(outcome.ok);
    assert.equal(outcome.value['emailValid'], false, `${v} should decode to false`);
  }
});

test('Hubspot.adapter.decode — missing Create Date rejects, does not throw', () => {
  const row = { ...HUBSPOT_ROW, 'Create Date': '' };
  const outcome = Hubspot.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
  assert.ok(!outcome.ok && outcome.reason.length > 0, 'reason must be non-empty');
});

test('Hubspot.adapter.decode — garbled Deal Value null-marks saleValue', () => {
  const row = { ...HUBSPOT_ROW, 'Deal Value': 'not-a-number' };
  const outcome = Hubspot.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['saleValue'], null);
});

test('Hubspot.adapter.decode — missing optional fields produce null, not undefined', () => {
  const row = { ...HUBSPOT_ROW, 'City': '', 'fbclid': undefined, 'gclid': '' };
  const outcome = Hubspot.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['city'], null);
  assert.equal(outcome.value['fbclid'], null);
  assert.equal(outcome.value['gclid'], null);
  assert.notEqual(outcome.value['city'], undefined);
});

test('Hubspot.adapter.decode — unknown Lead Status maps to unknown', () => {
  const row = { ...HUBSPOT_ROW, 'Lead Status': 'SOME_NOVEL_VALUE' };
  const outcome = Hubspot.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['status'], 'unknown');
});

// ── HighLevel decode ──────────────────────────────────────────────────────────

test('Highlevel.adapter.decode — happy path: lead_fact with correct fields', () => {
  const outcome = Highlevel.adapter.decode({ 'row': HIGHLEVEL_ROW });
  assert.ok(outcome.ok, 'Expected ok:true');
  assert.equal(outcome.recordType, 'lead_fact');
  const v = outcome.value;
  assert.equal(v['email'], 'mary.johnson88@yahoo.com');
  assert.equal(v['status'], 'approved');
  assert.equal(v['emailValid'], true);
  assert.equal(v['phoneValid'], true);
  assert.equal(v['platform'], 'highlevel');
  assert.equal(v['country'], 'US');
  assert.equal(v['region'], 'AZ');
  assert.equal(v['latitude'], 33.47);
  assert.equal(v['longitude'], -112.05);
});

test('Highlevel.adapter.decode — boolean normalization: yes/1 decode to true', () => {
  const row = { ...HIGHLEVEL_ROW, 'Email Valid': 'yes', 'Phone Valid': '1' };
  const outcome = Highlevel.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['emailValid'], true);
  assert.equal(outcome.value['phoneValid'], true);
});

test('Highlevel.adapter.decode — missing Created rejects', () => {
  const row = { ...HIGHLEVEL_ROW, 'Created': '' };
  const outcome = Highlevel.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
});

test('Highlevel.adapter.decode — Pipeline Stage Disqualified maps to disqualified', () => {
  const row = { ...HIGHLEVEL_ROW, 'Pipeline Stage': 'Disqualified' };
  const outcome = Highlevel.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['status'], 'disqualified');
});

test('Highlevel.adapter.decode — garbled Lead Value null-marks saleValue', () => {
  const row = { ...HIGHLEVEL_ROW, 'Lead Value': 'bad' };
  const outcome = Highlevel.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['saleValue'], null);
});

// ── Klaviyo decode ────────────────────────────────────────────────────────────

test('Klaviyo.adapter.decode — happy path: quality_fact with correct fields', () => {
  const outcome = Klaviyo.adapter.decode({ 'row': KLAVIYO_ROW });
  assert.ok(outcome.ok, 'Expected ok:true');
  assert.equal(outcome.recordType, 'quality_fact');
  const v = outcome.value;
  assert.equal(v['email'], 'sarah.wilson77@outlook.com');
  assert.equal(v['status'], 'approved');
  assert.equal(v['unsubscribe'], false);
  assert.equal(v['complaint'], false);
  assert.equal(v['platform'], 'klaviyo');
  assert.equal(v['leadId'], 'K001A8F2C3');
});

test('Klaviyo.adapter.decode — Suppressed true/TRUE/1 set unsubscribe to true', () => {
  const variants = ['true', 'TRUE', '1'] as const;
  for (const variant of variants) {
    const row = {
      ...KLAVIYO_ROW,
      'Last Open': '2026-06-24T21:45:00Z',
      'Suppressed': variant
    };
    const outcome = Klaviyo.adapter.decode({ 'row': row });
    assert.ok(outcome.ok);
    assert.equal(outcome.value['unsubscribe'], true, `${variant} should set unsubscribe=true`);
  }
});

test('Klaviyo.adapter.decode — missing email rejects', () => {
  const row = { ...KLAVIYO_ROW, 'Email': '' };
  const outcome = Klaviyo.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
});

test('Klaviyo.adapter.decode — missing Last Open and Last Click rejects', () => {
  const row = { ...KLAVIYO_ROW, 'Last Click': '', 'Last Open': '' };
  const outcome = Klaviyo.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
});

test('Klaviyo.adapter.decode — falls back to Last Click when Last Open absent', () => {
  const row = { ...KLAVIYO_ROW, 'Last Open': '' };
  const outcome = Klaviyo.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['occurredAt'], '2026-06-24T22:00:00Z');
});

test('Klaviyo.adapter.decode — SPAM_COMPLAINT Suppression Reason sets complaint to true', () => {
  const row = {
    ...KLAVIYO_ROW,
    'Email Marketing Consent': 'UNSUBSCRIBED',
    'Suppressed': 'true',
    'Suppression Reason': 'SPAM_COMPLAINT'
  };
  const outcome = Klaviyo.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['complaint'], true);
  assert.equal(outcome.value['status'], 'rejected');
});

// ── Mailchimp decode ──────────────────────────────────────────────────────────

test('Mailchimp.adapter.decode — happy path: quality_fact with correct fields', () => {
  const outcome = Mailchimp.adapter.decode({ 'row': MAILCHIMP_ROW });
  assert.ok(outcome.ok, 'Expected ok:true');
  assert.equal(outcome.recordType, 'quality_fact');
  const v = outcome.value;
  assert.equal(v['email'], 'thomas.davis55@hotmail.com');
  assert.equal(v['status'], 'pending');
  assert.equal(v['unsubscribe'], false);
  assert.equal(v['complaint'], false);
  assert.equal(v['platform'], 'mailchimp');
  assert.equal(v['country'], 'US');
  assert.equal(v['timezone'], 'America/Phoenix');
  assert.equal(v['latitude'], 33.45);
  assert.equal(v['longitude'], -112.07);
  assert.equal(v['memberRating'], 4);
});

test('Mailchimp.adapter.decode — UNSUB_TIME non-empty sets unsubscribe to true', () => {
  const row = {
    ...MAILCHIMP_ROW,
    'UNSUB_REASON': 'NORMAL',
    'UNSUB_TIME': '2026-06-23T10:00:00Z'
  };
  const outcome = Mailchimp.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['unsubscribe'], true);
  assert.equal(outcome.value['status'], 'rejected');
});

test('Mailchimp.adapter.decode — ABUSE reason sets complaint to true', () => {
  const row = {
    ...MAILCHIMP_ROW,
    'UNSUB_REASON': 'ABUSE',
    'UNSUB_TIME': '2026-06-23T10:00:00Z'
  };
  const outcome = Mailchimp.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['complaint'], true);
  assert.equal(outcome.value['status'], 'rejected');
});

test('Mailchimp.adapter.decode — missing Email Address rejects', () => {
  const row = { ...MAILCHIMP_ROW, 'Email Address': '' };
  const outcome = Mailchimp.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
});

test('Mailchimp.adapter.decode — missing OPTIN_TIME rejects', () => {
  const row = { ...MAILCHIMP_ROW, 'OPTIN_TIME': '' };
  const outcome = Mailchimp.adapter.decode({ 'row': row });
  assert.equal(outcome.ok, false);
});

test('Mailchimp.adapter.decode — garbled MEMBER_RATING null-marks memberRating', () => {
  const row = { ...MAILCHIMP_ROW, 'MEMBER_RATING': 'bad' };
  const outcome = Mailchimp.adapter.decode({ 'row': row });
  assert.ok(outcome.ok);
  assert.equal(outcome.value['memberRating'], null);
});

// ── Encode round-trips ────────────────────────────────────────────────────────

test('Hubspot.adapter.encode — returns Record<string, string> with no non-string values', () => {
  const outcome = Hubspot.adapter.decode({ 'row': HUBSPOT_ROW });
  assert.ok(outcome.ok);
  const encoded = Hubspot.adapter.encode({ 'record': outcome.value });
  for (const [k, v] of Object.entries(encoded)) {
    assert.equal(typeof v, 'string', `encode key ${k} must be string`);
  }
  assert.equal(encoded['Record ID'], '1000042');
  assert.equal(encoded['Email'], 'john.smith42@gmail.com');
});

test('Highlevel.adapter.encode — returns Record<string, string>', () => {
  const outcome = Highlevel.adapter.decode({ 'row': HIGHLEVEL_ROW });
  assert.ok(outcome.ok);
  const encoded = Highlevel.adapter.encode({ 'record': outcome.value });
  for (const [k, v] of Object.entries(encoded)) {
    assert.equal(typeof v, 'string', `encode key ${k} must be string`);
  }
});

test('Klaviyo.adapter.encode — returns Record<string, string>', () => {
  const outcome = Klaviyo.adapter.decode({ 'row': KLAVIYO_ROW });
  assert.ok(outcome.ok);
  const encoded = Klaviyo.adapter.encode({ 'record': outcome.value });
  for (const [k, v] of Object.entries(encoded)) {
    assert.equal(typeof v, 'string', `encode key ${k} must be string`);
  }
  assert.equal(encoded['Email'], 'sarah.wilson77@outlook.com');
});

test('Mailchimp.adapter.encode — returns Record<string, string>', () => {
  const outcome = Mailchimp.adapter.decode({ 'row': MAILCHIMP_ROW });
  assert.ok(outcome.ok);
  const encoded = Mailchimp.adapter.encode({ 'record': outcome.value });
  for (const [k, v] of Object.entries(encoded)) {
    assert.equal(typeof v, 'string', `encode key ${k} must be string`);
  }
  assert.equal(encoded['Email Address'], 'thomas.davis55@hotmail.com');
});

// ── fieldMap coverage ─────────────────────────────────────────────────────────

test('all adapters expose non-empty fieldMap with string predicate values', () => {
  const adapters = [
    Hubspot.adapter,
    Highlevel.adapter,
    Klaviyo.adapter,
    Mailchimp.adapter
  ];
  for (const adapter of adapters) {
    assert.ok(adapter.fieldMap.size > 0, `${adapter.id} fieldMap must be non-empty`);
    for (const [col, pred] of adapter.fieldMap) {
      assert.equal(typeof col, 'string', `${adapter.id} fieldMap key must be string`);
      assert.ok(pred.startsWith('urn:leadography:predicate:'), `${adapter.id} fieldMap value must be canonical IRI`);
    }
  }
});
