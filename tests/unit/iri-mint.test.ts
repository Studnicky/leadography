/**
 * iri-mint.test.ts — behavioral tests for IriMint and new LeadographyIris consts.
 *
 * Covers:
 *   - forRecord: determinism, key-order-independence, distinct fields → distinct IRIs
 *   - forActivity: determinism and IRI shape
 *   - LeadographyIris: provenanceActivityBase and provenanceMergeBase consts exist
 *
 * Run: npx tsx --test tests/unit/iri-mint.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { IriMint } from '../../src/graph/IriMint.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';

// ── IriMint.forRecord ─────────────────────────────────────────────────────────

test('forRecord: same input produces the same IRI (determinism)', () => {
  const args = {
    'recordType': 'entity:lead',
    'requiredFields': { 'email': 'a@b.com', 'platform': 'meta' }
  };
  const iri1 = IriMint.forRecord(args);
  const iri2 = IriMint.forRecord(args);
  assert.equal(iri1, iri2);
});

test('forRecord: key-order-independence — same fields, different insertion order', () => {
  const iri1 = IriMint.forRecord({
    'recordType': 'entity:lead',
    'requiredFields': { 'email': 'a@b.com', 'platform': 'meta' }
  });
  const iri2 = IriMint.forRecord({
    'recordType': 'entity:lead',
    'requiredFields': { 'platform': 'meta', 'email': 'a@b.com' }
  });
  assert.equal(iri1, iri2, 'key insertion order must not affect the IRI');
});

test('forRecord: different required fields produce different IRIs', () => {
  const iri1 = IriMint.forRecord({
    'recordType': 'entity:lead',
    'requiredFields': { 'email': 'a@b.com' }
  });
  const iri2 = IriMint.forRecord({
    'recordType': 'entity:lead',
    'requiredFields': { 'email': 'x@y.com' }
  });
  assert.notEqual(iri1, iri2, 'different field values must produce different IRIs');
});

test('forRecord: different record types produce different IRIs for the same fields', () => {
  const fields = { 'id': '123' };
  const iri1 = IriMint.forRecord({ 'recordType': 'entity:lead', 'requiredFields': fields });
  const iri2 = IriMint.forRecord({ 'recordType': 'entity:click', 'requiredFields': fields });
  assert.notEqual(iri1, iri2, 'recordType must be part of the IRI');
});

test('forRecord: IRI matches urn:leadography:<recordType>:<8-char-hex> shape', () => {
  const iri = IriMint.forRecord({ 'recordType': 'entity:lead', 'requiredFields': { 'id': '123' } });
  assert.match(iri, /^urn:leadography:entity:lead:[0-9a-f]{8}$/u);
});

// ── IriMint.forActivity ───────────────────────────────────────────────────────

test('forActivity: same seed parts produce the same IRI (determinism)', () => {
  const args = {
    'activityType': 'provenance:activity',
    'seedParts': ['correlation', 'urn:leadography:entity:lead:abc123']
  };
  const iri1 = IriMint.forActivity(args);
  const iri2 = IriMint.forActivity(args);
  assert.equal(iri1, iri2);
});

test('forActivity: different seed parts produce different IRIs', () => {
  const iri1 = IriMint.forActivity({ 'activityType': 'provenance:activity', 'seedParts': ['ingest', 'row-1'] });
  const iri2 = IriMint.forActivity({ 'activityType': 'provenance:activity', 'seedParts': ['ingest', 'row-2'] });
  assert.notEqual(iri1, iri2);
});

test('forActivity: IRI matches urn:leadography:<activityType>:<8-char-hex> shape', () => {
  const iri = IriMint.forActivity({ 'activityType': 'provenance:activity', 'seedParts': ['ingest', 'row-1'] });
  assert.match(iri, /^urn:leadography:provenance:activity:[0-9a-f]{8}$/u);
});

// ── LeadographyIris consts ────────────────────────────────────────────────────

test('LeadographyIris.provenanceActivityBase has correct value', () => {
  assert.equal(
    LeadographyIris.provenanceActivityBase,
    'urn:leadography:provenance:activity'
  );
});

test('LeadographyIris.provenanceMergeBase has correct value', () => {
  assert.equal(
    LeadographyIris.provenanceMergeBase,
    'urn:leadography:provenance:merge:'
  );
});
