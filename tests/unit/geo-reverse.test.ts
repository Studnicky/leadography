/**
 * Behavioural tests for CountryCentroid (REQ-ENR-2/3, REQ-PROV-1).
 *
 * Covers the public API surface only: lookup + enrich.
 * No internal implementation details are tested.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CountryCentroid } from '../../src/geo/CountryCentroid.js';

// ---------------------------------------------------------------------------
// Continental US bounding box (excludes Alaska, Hawaii, and territories)
// ---------------------------------------------------------------------------
const CONUS_LAT_MIN = 24;
const CONUS_LAT_MAX = 49;
const CONUS_LNG_MIN = -125;
const CONUS_LNG_MAX = -66;

describe('CountryCentroid.lookup', () => {
  it('returns a coordinate for "US" that falls within continental-US bounds', () => {
    const result = CountryCentroid.lookup({ 'country': 'US' });

    assert.notEqual(result, null, 'lookup("US") must not return null');
    assert.ok(
      result !== null
      && result.lat >= CONUS_LAT_MIN
      && result.lat <= CONUS_LAT_MAX,
      `US lat ${result?.lat} must be in [${CONUS_LAT_MIN}, ${CONUS_LAT_MAX}]`
    );
    assert.ok(
      result !== null
      && result.lng >= CONUS_LNG_MIN
      && result.lng <= CONUS_LNG_MAX,
      `US lng ${result?.lng} must be in [${CONUS_LNG_MIN}, ${CONUS_LNG_MAX}]`
    );
  });

  it('accepts lowercase country codes', () => {
    const upper = CountryCentroid.lookup({ 'country': 'US' });
    const lower = CountryCentroid.lookup({ 'country': 'us' });

    assert.deepEqual(lower, upper, 'lowercase and uppercase codes must resolve identically');
  });

  it('returns null for an unknown country code', () => {
    const result = CountryCentroid.lookup({ 'country': 'XX' });

    assert.equal(result, null, 'unknown code must return null');
  });

  it('returns null for an empty string', () => {
    const result = CountryCentroid.lookup({ 'country': '' });

    assert.equal(result, null, 'empty string must return null');
  });
});

describe('CountryCentroid.enrich', () => {
  it('returns a coordinate tagged provenanceKind "inferred" for "US"', () => {
    const result = CountryCentroid.enrich({ 'country': 'US' });

    assert.notEqual(result, null, 'enrich("US") must not return null');
    assert.equal(result?.provenanceKind, 'inferred', 'provenanceKind must be "inferred"');
  });

  it('enriched result lat/lng matches lookup result', () => {
    const looked = CountryCentroid.lookup({ 'country': 'DE' });
    const enriched = CountryCentroid.enrich({ 'country': 'DE' });

    assert.notEqual(enriched, null);
    assert.equal(enriched?.lat, looked?.lat);
    assert.equal(enriched?.lng, looked?.lng);
  });

  it('returns null for an unknown country code', () => {
    const result = CountryCentroid.enrich({ 'country': 'ZZ' });

    assert.equal(result, null, 'unknown code must return null from enrich');
  });
});
