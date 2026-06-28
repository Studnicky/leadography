/**
 * traffic-join-record.test.ts — behavioral tests for the TrafficJoinRecord
 * schema annotations and validate type-guard.
 *
 * Covers:
 *   - Schema-level description is non-empty.
 *   - Every top-level property has a non-empty description.
 *   - validate() accepts a representative valid object (all-null surfaces except iri).
 *   - validate() accepts a fully-populated happy-path object.
 *   - validate() rejects an object missing the required `iri` field.
 *   - validate() rejects an object with an out-of-range daypart value.
 *   - validate() rejects an object with a negative spend value.
 *
 * Run: npx tsx --test tests/unit/traffic-join-record.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TrafficJoinRecord } from '../../src/schemas/analysis/TrafficJoinRecord.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

type PropMap = Record<string, Record<string, unknown>>;
type SchemaLike = { properties?: PropMap; description?: string };

function assertSchemaDescription(label: string, schema: SchemaLike): void {
  assert.ok(
    typeof schema.description === 'string' && schema.description.length > 0,
    `${label} must have a non-empty schema-level description`
  );
}

function assertPropertiesDescribed(label: string, schema: SchemaLike): void {
  if (schema.properties == null) return;
  for (const [key, prop] of Object.entries(schema.properties)) {
    assert.ok(
      typeof prop['description'] === 'string' && (prop['description'] as string).length > 0,
      `${label}.properties.${key} must have a non-empty description`
    );
  }
}

// ── Inline fixtures ───────────────────────────────────────────────────────────

/** Minimal valid record: iri present, every other field null. */
const minimalValid: TrafficJoinRecord.Type = {
  'iri': 'urn:leadography:join:abc123',
  'pocketId': null,
  'campaignId': null,
  'clickId': null,
  'fbclid': null,
  'gclid': null,
  'leadId': null,
  'msclkid': null,
  'offerId': null,
  'subid': null,
  'transactionId': null,
  'ttclid': null,
  'clickIri': null,
  'leadIri': null,
  'postbackIri': null,
  'qualityIri': null,
  'spendIri': null,
  'daypart': null,
  'device': null,
  'h3Cell': null,
  'landingPageUrl': null,
  'platform': null,
  'currency': null,
  'impressions': null,
  'spend': null,
  'clickAt': null,
  'duplicateFlag': null,
  'emailValid': null,
  'leadAt': null,
  'leadQualityStatus': null,
  'phoneValid': null,
  'approvedAt': null,
  'eventName': null,
  'payout': null,
  'postbackAt': null,
  'postbackMargin': null,
  'postbackStatus': null,
  'revenue': null,
  'complaint': null,
  'lifecycleStage': null,
  'refundValue': null,
  'saleValue': null,
  'unsubscribe': null
};

/** Fully-populated record with all surfaces joined. */
const fullValid: TrafficJoinRecord.Type = {
  'iri': 'urn:leadography:join:def456',
  'pocketId': 'geo:84283099fffffff:meta:mobile:14:https://example.com/lp:offer_01',
  'campaignId': 'camp_001',
  'clickId': 'click_9a2b',
  'fbclid': 'fb_abc',
  'gclid': null,
  'leadId': 'lead_42',
  'msclkid': null,
  'offerId': 'offer_01',
  'subid': 'sub_99',
  'transactionId': 'txn_7f3e',
  'ttclid': null,
  'clickIri': 'urn:leadography:click:click_9a2b',
  'leadIri': 'urn:leadography:lead:lead_42',
  'postbackIri': 'urn:leadography:postback:txn_7f3e',
  'qualityIri': 'urn:leadography:quality:lead_42',
  'spendIri': 'urn:leadography:spend:camp_001:2024-01-15',
  'daypart': 14,
  'device': 'mobile',
  'h3Cell': '84283099fffffff',
  'landingPageUrl': 'https://example.com/lp',
  'platform': 'meta',
  'currency': 'USD',
  'impressions': 1200,
  'spend': 25.50,
  'clickAt': '2024-01-15T14:23:10Z',
  'duplicateFlag': false,
  'emailValid': true,
  'leadAt': '2024-01-15T14:24:05Z',
  'leadQualityStatus': 'approved',
  'phoneValid': true,
  'approvedAt': '2024-01-16T09:12:00Z',
  'eventName': 'sale',
  'payout': 18.00,
  'postbackAt': '2024-01-16T09:11:55Z',
  'postbackMargin': 7.00,
  'postbackStatus': 'approved',
  'revenue': 25.00,
  'complaint': false,
  'lifecycleStage': 'customer',
  'refundValue': 0,
  'saleValue': 250.00,
  'unsubscribe': false
};

// ── Schema annotation tests ───────────────────────────────────────────────────

describe('TrafficJoinRecord.Schema annotations', () => {
  it('has a non-empty schema-level description', () => {
    assertSchemaDescription('TrafficJoinRecord.Schema', TrafficJoinRecord.Schema);
  });

  it('all top-level properties have non-empty description', () => {
    assertPropertiesDescribed('TrafficJoinRecord.Schema', TrafficJoinRecord.Schema as SchemaLike);
  });
});

// ── validate() happy-path tests ───────────────────────────────────────────────

describe('TrafficJoinRecord.validate — happy paths', () => {
  it('accepts a minimal record with only iri set (all surfaces null)', () => {
    assert.ok(
      TrafficJoinRecord.validate(minimalValid),
      'minimal valid record (all-null surfaces) must pass validate'
    );
  });

  it('accepts a fully-populated record with all surfaces joined', () => {
    assert.ok(
      TrafficJoinRecord.validate(fullValid),
      'fully-populated record must pass validate'
    );
  });
});

// ── validate() rejection tests ────────────────────────────────────────────────

describe('TrafficJoinRecord.validate — rejections', () => {
  it('rejects an object missing the required iri field', () => {
    const { iri: _omit, ...invalid } = minimalValid;
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'object missing iri must fail validate'
    );
  });

  it('rejects an object where iri is an empty string', () => {
    const invalid = { ...minimalValid, 'iri': '' };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'empty-string iri must fail validate'
    );
  });

  it('rejects a record with daypart below 0', () => {
    const invalid = { ...minimalValid, 'daypart': -1 };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'daypart < 0 must fail validate'
    );
  });

  it('rejects a record with daypart above 23', () => {
    const invalid = { ...minimalValid, 'daypart': 24 };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'daypart > 23 must fail validate'
    );
  });

  it('rejects a record with negative spend', () => {
    const invalid = { ...minimalValid, 'spend': -0.01 };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'negative spend must fail validate'
    );
  });

  it('rejects a record with negative payout', () => {
    const invalid = { ...minimalValid, 'payout': -1 };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'negative payout must fail validate'
    );
  });

  it('rejects an object with an unknown additional property', () => {
    const invalid = { ...minimalValid, 'unknownField': 'extra' };
    assert.equal(
      TrafficJoinRecord.validate(invalid),
      false,
      'object with additional property must fail validate (additionalProperties: false)'
    );
  });
});
