/**
 * Unit tests for Geohash.isValid and CountryCode.isValid / CountryCode.normalize.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Geohash } from '../../src/dimensions/geohash.js';
import { CountryCode } from '../../src/geo/CountryCode.js';

describe('Geohash.isValid', () => {
  it('returns true for a valid geohash-3 string', () => {
    assert.ok(Geohash.isValid('dr5'));
  });

  it('returns true for a valid geohash-4 string', () => {
    assert.ok(Geohash.isValid('dr5r'));
  });

  it('returns false for empty string', () => {
    assert.ok(!Geohash.isValid(''));
  });

  it('returns true for the former no-geo sentinel "000"', () => {
    assert.ok(Geohash.isValid('000'));
  });

  it('returns false for a string containing uppercase chars (not in BASE32)', () => {
    assert.ok(!Geohash.isValid('DR5R'));
  });

  it('returns false for a string containing invalid BASE32 chars', () => {
    assert.ok(!Geohash.isValid('abc!'));
  });

  it('encodes to a valid geohash', () => {
    const gh = Geohash.encode(40.71, -74.00, 3);
    assert.ok(Geohash.isValid(gh), `encoded geohash '${gh}' should be valid`);
  });
});

describe('CountryCode.isValid', () => {
  it('returns true for known country codes', () => {
    assert.ok(CountryCode.isValid('US'));
    assert.ok(CountryCode.isValid('GB'));
    assert.ok(CountryCode.isValid('DE'));
  });

  it('returns false for "ZZ"', () => {
    assert.ok(!CountryCode.isValid('ZZ'));
  });

  it('returns false for empty string', () => {
    assert.ok(!CountryCode.isValid(''));
  });

  it('returns false for lowercase code', () => {
    assert.ok(!CountryCode.isValid('us'));
  });
});

describe('CountryCode.normalize', () => {
  it('returns uppercase code for a valid lowercase input', () => {
    assert.strictEqual(CountryCode.normalize('us'), 'US');
  });

  it('returns the code for a valid uppercase input', () => {
    assert.strictEqual(CountryCode.normalize('US'), 'US');
  });

  it('returns null for "ZZ"', () => {
    assert.strictEqual(CountryCode.normalize('ZZ'), null);
  });

  it('returns null for null input', () => {
    assert.strictEqual(CountryCode.normalize(null), null);
  });

  it('returns null for undefined input', () => {
    assert.strictEqual(CountryCode.normalize(undefined), null);
  });

  it('returns null for empty string', () => {
    assert.strictEqual(CountryCode.normalize(''), null);
  });

  it('trims whitespace before validation', () => {
    assert.strictEqual(CountryCode.normalize('  US  '), 'US');
  });
});
