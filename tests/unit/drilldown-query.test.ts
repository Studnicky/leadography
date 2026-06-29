/**
 * drilldown-query.test.ts — parity proof for DrilldownQuery.build.
 *
 * Seeds an in-memory N3StoreAdapter with a set of records spanning different
 * dimension pockets, then for each representative dimension key asserts that
 * `DrilldownQuery.build(dk)` (run via adapter.sparqlSelect) selects exactly
 * the same record IRIs as the reference implementation of the old client-side
 * dimMatch logic.
 *
 * Also verifies hostile-literal escaping: a record whose field value contains
 * `"` does not cause injection and is correctly matched or excluded.
 *
 * Run: npx tsx --test tests/unit/drilldown-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { N3StoreAdapter } from '../../src/graph/adapters/N3StoreAdapter.js';
import { DrilldownQuery } from '../../src/orchestration/DrilldownQuery.js';

// ── Namespace constants ────────────────────────────────────────────────────────

const PRED = 'urn:leadography:predicate:';
const EX   = 'urn:leadography:test:record:';
const GRAPH = 'urn:leadography:graph:data';

// ── Reference record type (mirrors what the seed stores) ──────────────────────

type SeedRecord = {
  readonly country?:   string;
  readonly device?:    string;
  readonly geohash:    string;
  readonly iri:        string;
  readonly localHour?: number;
  readonly offerId?:   string;
  readonly platform:   string;
  readonly region?:    string;
};

// ── Reference implementation of the old client-side dimMatch ──────────────────
//
// Reproduces ScoreRecordNode.buildDimensionKey and the worker's dimMatch exactly:
//   country  → rec.country ?? 'ZZ'       must equal dk.country
//   daypart  → rec.localHour ?? 0        must equal dk.daypart
//   device   → dk.device === null  → rec.device must be absent
//             dk.device !== null  → rec.device present and equal
//   offerId  → same pattern as device
//   region   → same pattern as device
//   geohash  → rec.geohash must equal dk.geohash (stored directly)
//   platform → rec.platform must equal dk.platform

function referenceFilter(
  records: readonly SeedRecord[],
  dk: DrilldownQuery.DimensionKeyLikeType
): string[] {
  return records
    .filter((rec) => {
      if (rec.platform !== dk.platform) { return false; }
      if (rec.geohash !== dk.geohash) { return false; }

      const country = rec.country ?? 'ZZ';
      if (country !== dk.country) { return false; }

      const hour = rec.localHour ?? 0;
      if (hour !== dk.daypart) { return false; }

      const matchOptional = (recVal: string | undefined, keyVal: string | null): boolean => {
        if (keyVal === null) { return recVal === undefined; }
        return recVal !== undefined && recVal === keyVal;
      };

      if (!matchOptional(rec.device, dk.device)) { return false; }
      if (!matchOptional(rec.offerId, dk.offerId)) { return false; }
      if (!matchOptional(rec.region, dk.region)) { return false; }

      return true;
    })
    .map((rec) => rec.iri)
    .sort();
}

// ── Seed helpers ───────────────────────────────────────────────────────────────

function escapeTtl(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

function tripleStr(subject: string, predicate: string, literal: string): string {
  return `<${subject}> <${PRED}${predicate}> "${escapeTtl(literal)}" .`;
}

function seedAdapter(records: readonly SeedRecord[]): N3StoreAdapter {
  const adapter = new N3StoreAdapter();
  const lines: string[] = [];
  for (const rec of records) {
    lines.push(tripleStr(rec.iri, 'platform', rec.platform));
    lines.push(tripleStr(rec.iri, 'geohash', rec.geohash));
    if (rec.country !== undefined)   { lines.push(tripleStr(rec.iri, 'country',   rec.country)); }
    if (rec.localHour !== undefined) { lines.push(tripleStr(rec.iri, 'localHour', String(rec.localHour))); }
    if (rec.device !== undefined)    { lines.push(tripleStr(rec.iri, 'device',    rec.device)); }
    if (rec.offerId !== undefined)   { lines.push(tripleStr(rec.iri, 'offerId',   rec.offerId)); }
    if (rec.region !== undefined)    { lines.push(tripleStr(rec.iri, 'region',    rec.region)); }
  }
  adapter.parseTurtle(lines.join('\n'), GRAPH);
  return adapter;
}

async function queryIris(
  adapter: N3StoreAdapter,
  dk: DrilldownQuery.DimensionKeyLikeType
): Promise<string[]> {
  const sparql = DrilldownQuery.build(dk);
  const result = await adapter.sparqlSelect(sparql);
  assert.ok(result.success, `sparqlSelect failed: ${String(result.error)}`);
  assert.ok(result.data !== null);

  const seen = new Set<string>();
  for (const binding of result.data) {
    const v = binding.bindings['record']?.value;
    if (v !== undefined) { seen.add(v); }
  }
  return [...seen].sort();
}

// ── Seed records ───────────────────────────────────────────────────────────────
//
// R1: full concrete dims — country US, hour 14, device mobile, offerId X, region CA, geohash 9q5c
// R2: absent-bucket record — no country/hour/device/offerId/region; geohash 0000
// R3: differs from R1 in device only (desktop vs mobile)
// R4: differs from R1 in country only (GB vs US)
// R5: different platform entirely
// R6: hostile offerId containing " and ) — tests injection safety
// R7: country explicit 'ZZ' (edge case: stored as 'ZZ', not absent) + no hour/device/offerId/region

const ALL_RECORDS: readonly SeedRecord[] = [
  {
    'country':   'US',
    'device':    'mobile',
    'geohash':   '9q5c',
    'iri':       `${EX}r1`,
    'localHour': 14,
    'offerId':   'X',
    'platform':  'meta',
    'region':    'CA',
  },
  {
    // R2: absent-bucket pocket — no optional fields
    'geohash':   '0000',
    'iri':       `${EX}r2`,
    'platform':  'meta',
  },
  {
    // R3: device=desktop (differs from R1)
    'country':   'US',
    'device':    'desktop',
    'geohash':   '9q5c',
    'iri':       `${EX}r3`,
    'localHour': 14,
    'offerId':   'X',
    'platform':  'meta',
    'region':    'CA',
  },
  {
    // R4: country=GB (differs from R1)
    'country':   'GB',
    'device':    'mobile',
    'geohash':   '9q5c',
    'iri':       `${EX}r4`,
    'localHour': 14,
    'offerId':   'X',
    'platform':  'meta',
    'region':    'CA',
  },
  {
    // R5: different platform
    'country':   'US',
    'device':    'mobile',
    'geohash':   '9q5c',
    'iri':       `${EX}r5`,
    'localHour': 14,
    'offerId':   'X',
    'platform':  'google',
    'region':    'CA',
  },
  {
    // R6: hostile offerId with " ) } characters — injection safety test
    'country':   'US',
    'device':    'mobile',
    'geohash':   '9q5c',
    'iri':       `${EX}r6`,
    'localHour': 14,
    'offerId':   'a" ) } INJECT',
    'platform':  'meta',
    'region':    'CA',
  },
  {
    // R7: country stored explicitly as 'ZZ' + absent-bucket for hour/device/offerId/region
    'country':   'ZZ',
    'geohash':   '0000',
    'iri':       `${EX}r7`,
    'platform':  'meta',
  },
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('DrilldownQuery.build — parity with old client-side dimMatch', () => {

  it('DK1 (concrete US/14/mobile/X/CA/9q5c): matches only R1', async () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'mobile',
      'geohash':  '9q5c',
      'offerId':  'X',
      'platform': 'meta',
      'region':   'CA',
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    const expected = referenceFilter(ALL_RECORDS, dk);
    assert.deepEqual(got, expected, 'DK1: parity with reference filter');
    assert.deepEqual(got, [`${EX}r1`], 'DK1: exactly R1');
  });

  it('DK2 (absent bucket ZZ/0/null/null/null/0000): matches R2 and R7 (both absent or ZZ)', async () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'ZZ',
      'daypart':  0,
      'device':   null,
      'geohash':  '0000',
      'offerId':  null,
      'platform': 'meta',
      'region':   null,
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    const expected = referenceFilter(ALL_RECORDS, dk);
    // R2 (no country/hour stored) and R7 (country='ZZ', no hour) both match
    assert.deepEqual(got, expected, 'DK2: parity with reference filter');
    assert.deepEqual(got, [`${EX}r2`, `${EX}r7`].sort(), 'DK2: R2 and R7');
  });

  it('DK3 (device=desktop): matches only R3, not R1 (mobile)', async () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'desktop',
      'geohash':  '9q5c',
      'offerId':  'X',
      'platform': 'meta',
      'region':   'CA',
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    const expected = referenceFilter(ALL_RECORDS, dk);
    assert.deepEqual(got, expected, 'DK3: parity with reference filter');
    assert.deepEqual(got, [`${EX}r3`], 'DK3: exactly R3');
  });

  it('hostile offerId (DK6): matches R6 via correct escaping, no injection', async () => {
    const hostileOfferId = 'a" ) } INJECT';
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'mobile',
      'geohash':  '9q5c',
      'offerId':  hostileOfferId,
      'platform': 'meta',
      'region':   'CA',
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    const expected = referenceFilter(ALL_RECORDS, dk);
    // R6 has this exact offerId; the query must not blow up and must return only R6
    assert.deepEqual(got, expected, 'hostile offerId: parity with reference filter');
    assert.deepEqual(got, [`${EX}r6`], 'hostile offerId: R6 matched, no injection');
  });

  it('DK with offerId=X excludes R6 (hostile offerId) despite containing " chars', async () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'mobile',
      'geohash':  '9q5c',
      'offerId':  'X',
      'platform': 'meta',
      'region':   'CA',
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    // R6 has offerId='a" ) } INJECT' which must NOT be matched by offerId='X'
    assert.ok(!got.includes(`${EX}r6`), 'R6 with hostile offerId is excluded when dk.offerId=X');
  });

  it('different platform: google pocket matches R5 only', async () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'mobile',
      'geohash':  '9q5c',
      'offerId':  'X',
      'platform': 'google',
      'region':   'CA',
    };
    const adapter = seedAdapter(ALL_RECORDS);
    const got      = await queryIris(adapter, dk);
    const expected = referenceFilter(ALL_RECORDS, dk);
    assert.deepEqual(got, expected, 'google platform: parity with reference filter');
    assert.deepEqual(got, [`${EX}r5`], 'google platform: exactly R5');
  });

  it('DrilldownQuery.build generates query text via SparqlBuilder only (smoke check)', () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'US',
      'daypart':  14,
      'device':   'mobile',
      'geohash':  '9q5c',
      'offerId':  'X',
      'platform': 'meta',
      'region':   'CA',
    };
    const sparql = DrilldownQuery.build(dk);
    // Must be a well-formed SELECT
    assert.ok(sparql.startsWith('SELECT '), 'starts with SELECT');
    assert.ok(sparql.includes('WHERE {'), 'has WHERE clause');
    assert.ok(sparql.includes('GRAPH <urn:leadography:graph:data>'), 'scoped to dataGraph');
    // All pushed-down filters present
    assert.ok(sparql.includes('FILTER(STR(?platform) = "meta")'), 'platform filter');
    assert.ok(sparql.includes('FILTER(STR(?geohash) = "9q5c")'), 'geohash filter');
    assert.ok(sparql.includes('FILTER(STR(?country) = "US")'), 'country filter');
    assert.ok(sparql.includes('FILTER(STR(?localHour) = "14")'), 'localHour filter');
    assert.ok(sparql.includes('FILTER(STR(?device) = "mobile")'), 'device filter');
    assert.ok(sparql.includes('FILTER(STR(?offerId) = "X")'), 'offerId filter');
    assert.ok(sparql.includes('FILTER(STR(?region) = "CA")'), 'region filter');
    // Must include geohash required triple
    assert.ok(sparql.includes('<urn:leadography:predicate:geohash>'), 'geohash predicate triple');
    // No raw escStr-style single-replace (injection guard: no unescaped " inside filter values)
    assert.ok(!sparql.includes('escStr'), 'no escStr remnant');
  });

  it('absent-bucket filters use !BOUND forms for ZZ/0/null', () => {
    const dk: DrilldownQuery.DimensionKeyLikeType = {
      'country':  'ZZ',
      'daypart':  0,
      'device':   null,
      'geohash':  '0000',
      'offerId':  null,
      'platform': 'meta',
      'region':   null,
    };
    const sparql = DrilldownQuery.build(dk);
    assert.ok(sparql.includes('FILTER(!BOUND(?country) || STR(?country) = "ZZ")'), 'country absent-or-ZZ filter');
    assert.ok(sparql.includes('FILTER(!BOUND(?localHour) || STR(?localHour) = "0")'), 'localHour absent-or-0 filter');
    assert.ok(sparql.includes('FILTER(!BOUND(?device))'), 'device unbound filter');
    assert.ok(sparql.includes('FILTER(!BOUND(?offerId))'), 'offerId unbound filter');
    assert.ok(sparql.includes('FILTER(!BOUND(?region))'), 'region unbound filter');
  });
});
