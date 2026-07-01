/**
 * iri-mint-collision.test.ts — IriMint.forRecord collision-regression guard.
 *
 * Guards against the S0 data-loss bug where two click records sharing the same
 * {recordType, occurredAt} (the only schema-required fields) but differing in
 * non-required fields (e.g. geohash, device) received the same IRI, causing
 * their quads to merge in the graph and fromQuads to fail.
 *
 * Run: npx tsx --test tests/unit/iri-mint-collision.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { IriMint } from '../../src/graph/IriMint.js';

// Shared required-field tuple — identical across both collision candidates.
const REQUIRED_FIELDS = {
  'occurredAt': '2025-01-01T00:00:00Z',
  'recordType': 'click_fact'
} as const;

describe('IriMint.forRecord — collision regression guard', () => {

  it('two records sharing {recordType,occurredAt} but from different source rows mint DIFFERENT IRIs', () => {
    const iri1 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': { 'sourceFileId': 'upload-abc', 'sourceRowNumber': 0 }
    });
    const iri2 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': { 'sourceFileId': 'upload-abc', 'sourceRowNumber': 1 }
    });
    assert.notEqual(iri1, iri2, 'records from different rows must have distinct IRIs');
  });

  it('same source row always mints the SAME IRI (determinism)', () => {
    const locator = { 'sourceFileId': 'upload-abc', 'sourceRowNumber': 42 };
    const iri1 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': locator
    });
    const iri2 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': locator
    });
    assert.equal(iri1, iri2, 'same source row must always produce the same IRI');
  });

  it('different files with the same row index mint DIFFERENT IRIs', () => {
    const iri1 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': { 'sourceFileId': 'file-A', 'sourceRowNumber': 0 }
    });
    const iri2 = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': { 'sourceFileId': 'file-B', 'sourceRowNumber': 0 }
    });
    assert.notEqual(iri1, iri2, 'same row index from different files must have distinct IRIs');
  });

  it('IRI has the expected urn:leadography:<recordType>: prefix', () => {
    const iri = IriMint.forRecord({
      'recordType': 'click_fact',
      'requiredFields': { ...REQUIRED_FIELDS },
      'sourceLocator': { 'sourceFileId': 'file-A', 'sourceRowNumber': 0 }
    });
    assert.ok(iri.startsWith('urn:leadography:click_fact:'), `expected click_fact prefix, got: ${iri}`);
  });

  it('throws when a required field is missing (null)', () => {
    assert.throws(
      () => IriMint.forRecord({
        'recordType': 'click_fact',
        'requiredFields': { 'occurredAt': null, 'recordType': 'click_fact' },
        'sourceLocator': { 'sourceFileId': 'file-A', 'sourceRowNumber': 0 }
      }),
      { 'message': /missing required field 'occurredAt'/ }
    );
  });

});
