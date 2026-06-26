/**
 * Behavioural tests for NumberLocale, CurrencyCode, and LocalTime.
 * Covers public API only; no internal implementation details.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CurrencyCode } from '../../src/time/CurrencyCode.js';
import { LocalTime } from '../../src/time/LocalTime.js';
import { NumberLocale } from '../../src/time/NumberLocale.js';

// ---------------------------------------------------------------------------
// NumberLocale.parse
// ---------------------------------------------------------------------------

describe('NumberLocale.parse', () => {

  it('parses EN format "1,234.56" → 1234.56', () => {
    const result = NumberLocale.parse({ 'raw': '1,234.56' });
    assert.strictEqual(result, 1234.56);
  });

  it('parses DE format "1.234,56" → 1234.56', () => {
    const result = NumberLocale.parse({ 'raw': '1.234,56' });
    assert.strictEqual(result, 1234.56);
  });

  it('parses FR format "1 234,56" → 1234.56', () => {
    const result = NumberLocale.parse({ 'raw': '1 234,56' });
    assert.strictEqual(result, 1234.56);
  });

  it('parses "$1,234.50" → 1234.5', () => {
    const result = NumberLocale.parse({ 'raw': '$1,234.50' });
    assert.strictEqual(result, 1234.5);
  });

  it('parses "€1.234,50" → 1234.5', () => {
    const result = NumberLocale.parse({ 'raw': '€1.234,50' });
    assert.strictEqual(result, 1234.5);
  });

  it('returns null for "N/A"', () => {
    const result = NumberLocale.parse({ 'raw': 'N/A' });
    assert.strictEqual(result, null);
  });

  it('returns null for "-"', () => {
    const result = NumberLocale.parse({ 'raw': '-' });
    assert.strictEqual(result, null);
  });

  it('returns null for empty string', () => {
    const result = NumberLocale.parse({ 'raw': '' });
    assert.strictEqual(result, null);
  });

  it('parses a plain integer "1234" → 1234', () => {
    const result = NumberLocale.parse({ 'raw': '1234' });
    assert.strictEqual(result, 1234);
  });

  it('parses "1.234" — single dot with 3 trailing digits — as 1.234 (EN decimal)', () => {
    // Single dot, 3 digits after: last separator is dot → dot is decimal
    const result = NumberLocale.parse({ 'raw': '1.234' });
    assert.strictEqual(result, 1.234);
  });

});

// ---------------------------------------------------------------------------
// CurrencyCode.detect
// ---------------------------------------------------------------------------

describe('CurrencyCode.detect', () => {

  it('detects "$" → "USD"', () => {
    const result = CurrencyCode.detect({ 'raw': '$1,234.56' });
    assert.strictEqual(result, 'USD');
  });

  it('detects "€" → "EUR"', () => {
    const result = CurrencyCode.detect({ 'raw': '€1.234,56' });
    assert.strictEqual(result, 'EUR');
  });

  it('detects "£" → "GBP"', () => {
    const result = CurrencyCode.detect({ 'raw': '£99.99' });
    assert.strictEqual(result, 'GBP');
  });

  it('detects "¥" → "JPY"', () => {
    const result = CurrencyCode.detect({ 'raw': '¥1000' });
    assert.strictEqual(result, 'JPY');
  });

  it('returns null for a plain number string', () => {
    const result = CurrencyCode.detect({ 'raw': '1234.56' });
    assert.strictEqual(result, null);
  });

  it('returns null for an empty string', () => {
    const result = CurrencyCode.detect({ 'raw': '' });
    assert.strictEqual(result, null);
  });

});

// ---------------------------------------------------------------------------
// LocalTime.derive
// Hand-checked reference values:
//
//   epochMs=0 is 1970-01-01 00:00:00 UTC (Thursday, weekday=4)
//   epochMs=1_700_000_000_000 is 2023-11-14 22:13:20 UTC (Tuesday, weekday=2)
// ---------------------------------------------------------------------------

describe('LocalTime.derive', () => {

  it('epoch=0, offset=0 → localHour=0, weekday=4 (Thursday)', () => {
    const result = LocalTime.derive({ 'epochMs': 0, 'utcOffsetMinutes': 0 });
    assert.deepStrictEqual(result, { 'localHour': 0, 'weekday': 4 });
  });

  it('epoch=0, offset=+60 (UTC+1) → localHour=1, weekday=4', () => {
    const result = LocalTime.derive({ 'epochMs': 0, 'utcOffsetMinutes': 60 });
    assert.deepStrictEqual(result, { 'localHour': 1, 'weekday': 4 });
  });

  it('epoch=0, offset=-480 (UTC-8) → localHour=16, weekday=3 (Wednesday, prev day)', () => {
    const result = LocalTime.derive({ 'epochMs': 0, 'utcOffsetMinutes': -480 });
    assert.deepStrictEqual(result, { 'localHour': 16, 'weekday': 3 });
  });

  it('epoch=1_700_000_000_000, offset=0 → localHour=22, weekday=2 (Tuesday)', () => {
    const result = LocalTime.derive({ 'epochMs': 1_700_000_000_000, 'utcOffsetMinutes': 0 });
    assert.deepStrictEqual(result, { 'localHour': 22, 'weekday': 2 });
  });

  it('epoch=1_700_000_000_000, offset=+60 (UTC+1) → localHour=23, weekday=2', () => {
    const result = LocalTime.derive({ 'epochMs': 1_700_000_000_000, 'utcOffsetMinutes': 60 });
    assert.deepStrictEqual(result, { 'localHour': 23, 'weekday': 2 });
  });

  it('epoch=1_700_000_000_000, offset=-480 (UTC-8) → localHour=14, weekday=2', () => {
    const result = LocalTime.derive({ 'epochMs': 1_700_000_000_000, 'utcOffsetMinutes': -480 });
    assert.deepStrictEqual(result, { 'localHour': 14, 'weekday': 2 });
  });

});
