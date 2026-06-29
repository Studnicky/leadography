/**
 * nodes-enrich.test.ts — behavioral tests for the W3-3 enrichment nodes.
 *
 * Covers:
 *   EnrichGeoNode
 *     - coords-bearing canonical record → timezone + country tagged `derived`
 *     - country-only canonical record → centroid lat/lng tagged `inferred`
 *     - no resolvable geo data → all fields stay null (never invented)
 *   EnrichLocalTimeNode
 *     - known epoch + IANA timezone → localHour + weekday tagged `derived`
 *     - missing timezone → skips derivation (null stays null)
 *   ResolveJoinKeysNode
 *     - present join keys → normalised + `provided` provenance
 *     - whitespace-only key → coerced to null
 *     - missing canonical record → skipped
 *   CurrencyNode
 *     - string spend field → parsed to number + `derived` provenance
 *     - currency symbol → ISO-4217 code detected
 *     - already-numeric field → unchanged
 *
 * Run: npx tsx --test tests/unit/nodes-enrich.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Batch, NodeOutputBuilder, NodeRunner } from '@studnicky/dagonizer';

import { Geohash } from '../../src/dimensions/geohash.js';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { RowState } from '../../src/dags/state/RowState.js';
import { CountryCentroid } from '../../src/geo/CountryCentroid.js';
import { CoordTimezone } from '../../src/geo/CoordTimezone.js';
import { GeohashTzMap } from '../../src/geo/GeohashTzMap.js';
import { LocalTime } from '../../src/time/LocalTime.js';
import { NumberLocale } from '../../src/time/NumberLocale.js';
import { CurrencyNode } from '../../src/nodes/enrich/CurrencyNode.js';
import { EnrichGeoNode } from '../../src/nodes/enrich/EnrichGeoNode.js';
import { EnrichLocalTimeNode } from '../../src/nodes/enrich/EnrichLocalTimeNode.js';
import { ResolveJoinKeysNode } from '../../src/nodes/enrich/ResolveJoinKeysNode.js';
import { RowEnrichState } from '../../src/nodes/enrich/RowEnrichState.js';

// ── Shared test context ───────────────────────────────────────────────────────

/** Minimal NodeContextType for test execution. */
const TEST_CONTEXT = {
  'dagName': 'test-dag',
  'nodeName': 'test-node',
  'outputSchemaValidator': null,
  'signal': new AbortController().signal,
  'validateOutputs': false,
};

/** Build a minimal RowState.Type for tests. */
function makeRow(
  partial: Partial<RowState.Type> & { 'fileId': string }
): RowState.Type {
  return {
    'canonicalRecord': null,
    'decodeOutcome': null,
    'detectedModel': null,
    'enrichment': null,
    'fileId': partial.fileId,
    'quads': [],
    'rawRow': {},
    'recordIri': null,
    'rowIndex': 0,
    ...partial,
  };
}

// ── Geo service stub (uses real geo substrate) ────────────────────────────────

const GEO_MAP = new GeohashTzMap();

const GEO_STUB: DagServices.GeoServiceInterface = {
  centroid(countryCode: string) {
    return CountryCentroid.lookup({ 'country': countryCode });
  },
  countryFromLocale(locale: string) {
    try {
      const region = new Intl.Locale(locale).region;
      return typeof region === 'string' && region.length > 0 ? region : null;
    } catch {
      return null;
    }
  },
  timezoneFromCoords(lat: number, lng: number) {
    try {
      const result = GEO_MAP.lookup(lat, lng);
      return result.timezone.length > 0 ? result.timezone : null;
    } catch {
      return null;
    }
  },
};

// ── Time service stub (uses real time substrate) ──────────────────────────────

const TIME_STUB: DagServices.TimeServiceInterface = {
  deriveLocal(args) {
    return LocalTime.derive(args);
  },
  parseNumber(args) {
    return NumberLocale.parse(args);
  },
};

// ── EnrichGeoNode tests ───────────────────────────────────────────────────────

describe('EnrichGeoNode — coords → derived timezone + country', () => {
  it('derives timezone from lat/lng and tags it derived', async () => {
    // Phoenix AZ: lat=33.45, lng=-112.07 → America/Phoenix
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'latitude': 33.45, 'longitude': -112.07 },
      'fileId': 'test-file-01',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('enriched')?.size, 1, 'expected enriched output');

    const enrichment = state.row.enrichment;
    assert.notEqual(enrichment, null, 'enrichment must be set');

    assert.notEqual(enrichment?.timezone, null, 'timezone must not be null');

    const tzProv = enrichment?.provenance['timezone'];
    assert.equal(tzProv?.provenanceType, 'derived', 'timezone provenance must be derived');
    assert.notEqual(tzProv?.agent, undefined, 'timezone agent must be set');
  });

  it('derives country from lat/lng and tags it derived', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'latitude': 33.45, 'longitude': -112.07 },
      'fileId': 'test-file-02',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.country, 'US', 'derived country must be US');

    const countryProv = enrichment?.provenance['country'];
    assert.equal(countryProv?.provenanceType, 'derived', 'country provenance must be derived');
  });

  it('marks lat/lng as provided when they were in the source', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'latitude': 33.45, 'longitude': -112.07 },
      'fileId': 'test-file-03',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.provenance['lat']?.provenanceType, 'provided');
    assert.equal(enrichment?.provenance['lng']?.provenanceType, 'provided');
    assert.equal(enrichment?.lat, 33.45);
    assert.equal(enrichment?.lng, -112.07);
  });
});

describe('EnrichGeoNode — country-only → inferred centroid', () => {
  it('infers centroid lat/lng from country code and tags inferred', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'country': 'US' },
      'fileId': 'test-file-04',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('enriched')?.size, 1, 'expected enriched output');

    const enrichment = state.row.enrichment;
    assert.notEqual(enrichment?.lat, null, 'lat must be inferred from country');
    assert.notEqual(enrichment?.lng, null, 'lng must be inferred from country');

    assert.equal(enrichment?.provenance['lat']?.provenanceType, 'inferred', 'lat provenance must be inferred');
    assert.equal(enrichment?.provenance['lng']?.provenanceType, 'inferred', 'lng provenance must be inferred');
    assert.equal(enrichment?.provenance['country']?.provenanceType, 'provided', 'country provenance must be provided');
  });

  it('inferred US centroid lat falls within continental-US bounds', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'country': 'US' },
      'fileId': 'test-file-05',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const lat = state.row.enrichment?.lat;
    assert.ok(
      typeof lat === 'number' && lat >= 24 && lat <= 50,
      `US centroid lat ${String(lat)} must be in [24, 50]`
    );
  });
});

describe('EnrichGeoNode — unresolvable fields stay null', () => {
  it('skips when canonicalRecord is null', async () => {
    const state = new RowEnrichState(makeRow({ 'fileId': 'test-file-06' }));

    const node = new EnrichGeoNode(GEO_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('skipped')?.size, 1, 'expected skipped');
    assert.equal(state.row.enrichment, null, 'enrichment must stay null');
  });

  it('leaves all fields null when no geo data is in the record', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'platform': 'meta', 'recordType': 'spend_fact' },
      'fileId': 'test-file-07',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.country, null, 'country must stay null');
    assert.equal(enrichment?.lat, null, 'lat must stay null');
    assert.equal(enrichment?.lng, null, 'lng must stay null');
    assert.equal(enrichment?.timezone, null, 'timezone must stay null');
  });

  it('does not invent a centroid for an unknown country code', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'country': 'XX' },
      'fileId': 'test-file-08',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.lat, null, 'unknown country must not produce lat');
    assert.equal(enrichment?.lng, null, 'unknown country must not produce lng');
  });
});

// ── EnrichGeoNode geohash tests ──────────────────────────────────────────────

describe('EnrichGeoNode — geohash computation', () => {
  it('computes geohash-4 from provided lat/lng and tags provenance derived', async () => {
    // Phoenix AZ: lat=33.45, lng=-112.07
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'latitude': 33.45, 'longitude': -112.07 },
      'fileId': 'test-geohash-01',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.notEqual(enrichment, null, 'enrichment must be set');

    const expected = Geohash.encode(33.45, -112.07, 4);
    assert.equal(enrichment?.geohash, expected, `geohash must equal Geohash.encode(33.45,-112.07,4) = "${expected}"`);
    assert.equal(enrichment?.provenance['geohash']?.provenanceType, 'derived', 'geohash provenance must be derived');
  });

  it('sets geohash to "0000" when no coordinates are available', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'platform': 'meta', 'recordType': 'spend_fact' },
      'fileId': 'test-geohash-02',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.geohash, '0000', 'geohash must be "0000" when no coords are available');
    assert.equal(enrichment?.provenance['geohash']?.provenanceType, 'derived', 'geohash provenance must be derived even for fallback');
  });

  it('parity guard: ingest geohash equals ScoreRecordNode geohash for same coords', async () => {
    // ScoreRecordNode reads enrichment?.lat / enrichment?.lng and calls Geohash.encode(lat, lng, 4).
    // EnrichGeoNode must produce an identical value from the same enriched lat/lng pair.
    const LAT = 40.7128;
    const LNG = -74.0060;

    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'latitude': LAT, 'longitude': LNG },
      'fileId': 'test-geohash-03',
    }));

    const node = new EnrichGeoNode(GEO_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.notEqual(enrichment, null, 'enrichment must be set');

    // Simulate what ScoreRecordNode does:
    //   const lat = enrichment?.lat ?? null;
    //   const lng = enrichment?.lng ?? null;
    //   const geohash = lat !== null && lng !== null ? Geohash.encode(lat, lng, 4) : '0000';
    const lat = enrichment?.lat ?? null;
    const lng = enrichment?.lng ?? null;
    const scoreGeohash = lat !== null && lng !== null ? Geohash.encode(lat, lng, 4) : '0000';

    assert.equal(
      enrichment?.geohash,
      scoreGeohash,
      `ingest geohash "${String(enrichment?.geohash)}" must equal ScoreRecordNode geohash "${scoreGeohash}" for lat=${String(LAT)}, lng=${String(LNG)}`
    );
  });
});

// ── EnrichLocalTimeNode tests ─────────────────────────────────────────────────

describe('EnrichLocalTimeNode — derives localHour and weekday', () => {
  // 2026-06-26T15:00:00Z → Phoenix time (UTC-7) → 2026-06-26 08:00 local
  // 2026-06-26 is a Friday → weekday = 5
  const EPOCH_MS = new Date('2026-06-26T15:00:00Z').getTime();

  it('derives correct localHour from epoch + IANA timezone', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'occurredAt': '2026-06-26T15:00:00Z' },
      'enrichment': {
        'country': 'US',
        'geohash': null,
        'lat': 33.45,
        'lng': -112.07,
        'localHour': null,
        'provenance': {},
        'timezone': 'America/Phoenix',
        'utcOffset': null,
        'weekday': null,
      },
      'fileId': 'test-file-10',
    }));

    const node = new EnrichLocalTimeNode(TIME_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('derived')?.size, 1, 'expected derived output');

    const enrichment = state.row.enrichment;
    assert.notEqual(enrichment, null);

    // Phoenix is UTC-7 year-round (no DST). 15:00 UTC = 08:00 local.
    assert.equal(enrichment?.localHour, 8, 'localHour must be 8 (15 UTC - 7h offset)');
    assert.equal(enrichment?.weekday, 5, 'weekday must be 5 (Friday)');
  });

  it('tags localHour and weekday as derived', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'occurredAt': '2026-06-26T15:00:00Z' },
      'enrichment': {
        'country': 'US',
        'geohash': null,
        'lat': 33.45,
        'lng': -112.07,
        'localHour': null,
        'provenance': {},
        'timezone': 'America/Phoenix',
        'utcOffset': null,
        'weekday': null,
      },
      'fileId': 'test-file-11',
    }));

    const node = new EnrichLocalTimeNode(TIME_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.provenance['localHour']?.provenanceType, 'derived');
    assert.equal(enrichment?.provenance['weekday']?.provenanceType, 'derived');
  });

  it('sets utcOffset as ISO string', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'occurredAt': '2026-06-26T15:00:00Z' },
      'enrichment': {
        'country': 'US',
        'geohash': null,
        'lat': 33.45,
        'lng': -112.07,
        'localHour': null,
        'provenance': {},
        'timezone': 'America/Phoenix',
        'utcOffset': null,
        'weekday': null,
      },
      'fileId': 'test-file-12',
    }));

    const node = new EnrichLocalTimeNode(TIME_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    // America/Phoenix is -07:00
    assert.equal(state.row.enrichment?.utcOffset, '-07:00', 'utcOffset must be -07:00 for Phoenix');
  });

  it('skips when timezone is not set in enrichment', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'occurredAt': '2026-06-26T15:00:00Z' },
      'enrichment': {
        'country': null,
        'geohash': null,
        'lat': null,
        'lng': null,
        'localHour': null,
        'provenance': {},
        'timezone': null,
        'utcOffset': null,
        'weekday': null,
      },
      'fileId': 'test-file-13',
    }));

    const node = new EnrichLocalTimeNode(TIME_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('skipped')?.size, 1);
    assert.equal(state.row.enrichment?.localHour, null, 'localHour must stay null');
  });

  // Ensure the epochMs variable is referenced (required by noUnusedLocals on the describe scope)
  void EPOCH_MS;
});

// ── ResolveJoinKeysNode tests ─────────────────────────────────────────────────

describe('ResolveJoinKeysNode — normalises identity join keys', () => {
  it('resolves present join keys and tags them provided', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': {
        'clickId': 'click_abc',
        'gclid': 'gclid_xyz',
        'transactionId': 'txn_001',
      },
      'fileId': 'test-file-20',
    }));

    const node = new ResolveJoinKeysNode();
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('resolved')?.size, 1, 'expected resolved output');

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.provenance['joinKey.transactionId']?.provenanceType, 'provided');
    assert.equal(enrichment?.provenance['joinKey.clickId']?.provenanceType, 'provided');
    assert.equal(enrichment?.provenance['joinKey.gclid']?.provenanceType, 'provided');
  });

  it('trims whitespace from join key values', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': {
        'transactionId': '  txn_trimmed  ',
      },
      'fileId': 'test-file-21',
    }));

    const node = new ResolveJoinKeysNode();
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(
      state.row.canonicalRecord?.['transactionId'],
      'txn_trimmed',
      'transactionId must be trimmed'
    );
  });

  it('coerces whitespace-only key to null', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': {
        'gclid': '   ',
      },
      'fileId': 'test-file-22',
    }));

    const node = new ResolveJoinKeysNode();
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(
      state.row.canonicalRecord?.['gclid'],
      null,
      'whitespace-only gclid must become null'
    );
  });

  it('skips when canonicalRecord is null', async () => {
    const state = new RowEnrichState(makeRow({ 'fileId': 'test-file-23' }));

    const node = new ResolveJoinKeysNode();
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('skipped')?.size, 1);
  });
});

// ── CurrencyNode tests ────────────────────────────────────────────────────────

describe('CurrencyNode — normalises money strings', () => {
  it('parses a string spend field to a number and tags derived', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'spend': '$1,234.56' },
      'fileId': 'test-file-30',
    }));

    const node = new CurrencyNode(TIME_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('normalized')?.size, 1, 'expected normalized output');
    assert.equal(state.row.canonicalRecord?.['spend'], 1234.56, 'spend must parse to 1234.56');

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.provenance['amount.spend']?.provenanceType, 'derived');
  });

  it('detects USD currency code from dollar symbol', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'spend': '$42.00' },
      'fileId': 'test-file-31',
    }));

    const node = new CurrencyNode(TIME_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    const enrichment = state.row.enrichment;
    assert.equal(enrichment?.provenance['currencyCode.spend']?.provenanceType, 'derived');
    assert.equal(state.row.canonicalRecord?.['currency'], 'USD', 'currency code must be USD');
  });

  it('leaves already-numeric spend unchanged', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'spend': 99.5 },
      'fileId': 'test-file-32',
    }));

    const node = new CurrencyNode(TIME_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('skipped')?.size, 1, 'expected skipped for numeric spend');
    assert.equal(state.row.canonicalRecord?.['spend'], 99.5, 'numeric spend must not change');
  });

  it('skips when canonicalRecord is null', async () => {
    const state = new RowEnrichState(makeRow({ 'fileId': 'test-file-33' }));

    const node = new CurrencyNode(TIME_STUB);
    const result = await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(result.get('skipped')?.size, 1);
  });

  it('handles DE locale format "1.234,56" correctly', async () => {
    const state = new RowEnrichState(makeRow({
      'canonicalRecord': { 'payout': '1.234,56' },
      'fileId': 'test-file-34',
    }));

    const node = new CurrencyNode(TIME_STUB);
    await NodeRunner.run(node, Batch.of(state), TEST_CONTEXT);

    assert.equal(
      state.row.canonicalRecord?.['payout'],
      1234.56,
      'DE format "1.234,56" must parse to 1234.56'
    );
  });

  it('uses real CoordTimezone for Phoenix coords as integration check', () => {
    // Verify the CoordTimezone stub used in geo tests gives US for Phoenix coords
    const result = CoordTimezone.resolve(33.45, -112.07);
    assert.equal(result.country, 'US', 'CoordTimezone must resolve Phoenix coords to US');
    assert.ok(result.timezone.length > 0, 'CoordTimezone must return a non-empty timezone');
  });
});

// ── NodeOutputBuilder sanity ──────────────────────────────────────────────────

describe('NodeOutputBuilder sanity', () => {
  it('of() produces a valid NodeOutputType', () => {
    const out = NodeOutputBuilder.of('success');
    assert.equal(out.output, 'success');
    assert.deepEqual(out.errors, []);
  });
});
