/**
 * Unit tests for the pure-logic pieces introduced by the left-rail IA pass
 * (F-S-12 vendor vocabulary unification, F-S-13 all-skipped mapping guard,
 * F-X-36 bucket-duration ms↔minute conversion).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DurationField } from '../../src/app/panels/DurationField.js';
import { MappingSkipCheck } from '../../src/app/panels/MappingSkipCheck.js';
import { VendorVocabulary } from '../../src/app/panels/VendorVocabulary.js';

describe('DurationField.toMinutes / toMs', () => {
  it('converts the default bucket duration (300000ms) to 5 minutes', () => {
    assert.strictEqual(DurationField.toMinutes(300_000), 5);
  });

  it('converts minutes back to milliseconds', () => {
    assert.strictEqual(DurationField.toMs(5), 300_000);
  });

  it('round-trips a non-integer-minute value with rounding on the ms side', () => {
    const ms = DurationField.toMs(1.5);
    assert.strictEqual(ms, 90_000);
    assert.strictEqual(DurationField.toMinutes(ms), 1.5);
  });

  it('converts the schema minimum (1000ms) to a fractional minute', () => {
    assert.ok(Math.abs(DurationField.toMinutes(1_000) - 1 / 60) < 1e-9);
  });

  it('converts the schema maximum (86400000ms) to 1440 minutes', () => {
    assert.strictEqual(DurationField.toMinutes(86_400_000), 1440);
  });
});

describe('MappingSkipCheck.allSkipped', () => {
  const SKIP = '__skip__';

  it('returns true when every column maps to the skip sentinel', () => {
    const mapping = { 'col_a': SKIP, 'col_b': SKIP };
    assert.strictEqual(MappingSkipCheck.allSkipped(['col_a', 'col_b'], mapping, SKIP), true);
  });

  it('returns false when at least one column is mapped to a real predicate', () => {
    const mapping = { 'col_a': SKIP, 'col_b': 'leadography:spend' };
    assert.strictEqual(MappingSkipCheck.allSkipped(['col_a', 'col_b'], mapping, SKIP), false);
  });

  it('treats a column absent from the mapping as skipped', () => {
    const mapping = {};
    assert.strictEqual(MappingSkipCheck.allSkipped(['col_a'], mapping, SKIP), true);
  });

  it('returns false for an empty column list — nothing to skip', () => {
    assert.strictEqual(MappingSkipCheck.allSkipped([], {}, SKIP), false);
  });
});

describe('VendorVocabulary', () => {
  it('includes "unknown" first, followed by every PlatformId slug', () => {
    assert.strictEqual(VendorVocabulary.SLUGS[0], 'unknown');
    assert.strictEqual(VendorVocabulary.SLUGS.length, 13);
    assert.ok(VendorVocabulary.SLUGS.includes('redtrack'));
    assert.ok(VendorVocabulary.SLUGS.includes('taboola'));
    assert.ok(VendorVocabulary.SLUGS.includes('tiktok'));
    assert.ok(VendorVocabulary.SLUGS.includes('tune'));
  });

  it('has no duplicate slugs', () => {
    assert.strictEqual(new Set(VendorVocabulary.SLUGS).size, VendorVocabulary.SLUGS.length);
  });

  it('labels "unknown" and "ambiguous" as "Unknown"', () => {
    assert.strictEqual(VendorVocabulary.label('unknown'), 'Unknown');
    assert.strictEqual(VendorVocabulary.label('ambiguous'), 'Unknown');
  });

  it('labels a known slug with its generator-defined display label', () => {
    assert.strictEqual(VendorVocabulary.label('everflow'), 'Everflow');
    assert.strictEqual(VendorVocabulary.label('redtrack'), 'RedTrack');
  });

  it('falls back to the raw slug for an unrecognized value', () => {
    assert.strictEqual(VendorVocabulary.label('not-a-real-vendor'), 'not-a-real-vendor');
  });
});
