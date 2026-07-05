/**
 * country-code.test.ts — CountryCode.normalize() resolution behavior.
 *
 * Covers the fast path (already-valid alpha-2, case/whitespace tolerant)
 * and the country-coder fallback (full names, alpha-3 codes), plus
 * rejection of unresolvable input and the 'ZZ' sentinel.
 *
 * Run: npx tsx --test tests/unit/country-code.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CountryCode } from '../../src/geo/CountryCode.js';

// ── Fast path: already-valid alpha-2 ────────────────────────────────────────

test('normalize accepts an already-valid uppercase alpha-2 code', () => {
  assert.equal(CountryCode.normalize('SA'), 'SA');
});

test('normalize accepts a lowercase alpha-2 code and uppercases it', () => {
  assert.equal(CountryCode.normalize('us'), 'US');
});

test('normalize accepts a whitespace-padded alpha-2 code and trims it', () => {
  assert.equal(CountryCode.normalize(' GB '), 'GB');
});

// ── Fallback: country-coder resolution ──────────────────────────────────────

test('normalize resolves a full country name to its alpha-2 code', () => {
  assert.equal(CountryCode.normalize('Saudi Arabia'), 'SA');
});

test('normalize resolves an ISO 3166-1 alpha-3 code to its alpha-2 code', () => {
  assert.equal(CountryCode.normalize('SAU'), 'SA');
});

// ── Rejection ────────────────────────────────────────────────────────────────

test('normalize returns null for an unresolvable garbage string', () => {
  assert.equal(CountryCode.normalize('Not A Country'), null);
});

test('normalize returns null for an empty string', () => {
  assert.equal(CountryCode.normalize(''), null);
});

test('normalize returns null for null', () => {
  assert.equal(CountryCode.normalize(null), null);
});

test('normalize returns null for undefined', () => {
  assert.equal(CountryCode.normalize(undefined), null);
});

test('normalize returns null for the ZZ unresolved sentinel', () => {
  assert.equal(CountryCode.normalize('ZZ'), null);
});
