/**
 * Unit tests for CountryName (F-X-11 item 7): every ISO 3166-1 alpha-2 code
 * DemoDataPanel's target-countries picker offers (CountryCentroid.CODES —
 * the same table generators use directly for centroid-fallback geo
 * synthesis) must label to a real English name, not the bare code.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CountryCentroid } from '../../src/geo/CountryCentroid.js';
import { CountryName } from '../../src/app/vocab/CountryName.js';

describe('CountryName.label: real generator country source', () => {
  it('resolves every code in CountryCentroid.CODES (the target-countries picker\'s source list) to a non-code name', () => {
    assert.ok(CountryCentroid.CODES.length > 0);
    for (const code of CountryCentroid.CODES) {
      const label = CountryName.label(code);
      assert.notStrictEqual(label, code, `expected a real name for '${code}', got the raw code back`);
      assert.ok(label.length > 0);
    }
  });
});

describe('CountryName.label: unknown-code fallback', () => {
  it('falls back to the raw code for a code absent from CountryCentroid', () => {
    assert.strictEqual(CountryName.label('ZZ'), 'ZZ');
  });

  it('falls back to the raw string for a non-ISO input', () => {
    assert.strictEqual(CountryName.label('not-a-code'), 'not-a-code');
  });
});
