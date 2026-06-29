/**
 * orchestration-accumulate.test.ts — Wave 2 definition-of-done test suite.
 *
 * Covers:
 *   (a) Two sequential uploads with the same Services instance accumulate
 *       records into the same graph rather than resetting.
 *   (b) RecordRegistry cap eviction: excess(), evictOldest() FIFO ordering.
 *   (c) RecordRegistry.clear() empties the registry.
 *   (d) Enrichment predicates (localHour, latitude, longitude) appear in the
 *       data graph after ingest of a record with a country field.
 *   (e) Insights.run returns the expected shape (columns + rows array).
 *
 * Run: npx tsx --test tests/unit/orchestration-accumulate.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Geohash } from '../../src/dimensions/geohash.js';

import { Generators } from '../../src/generators/index.js';
import { Insights } from '../../src/insights/Insights.js';
import { RecordRegistry } from '../../src/orchestration/RecordRegistry.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Private helpers ────────────────────────────────────────────────────────────

/** Build a RedTrack-format SourcePayload from a header + row strings. */
function makeRedtrackSource(fileId: string, dataRows: readonly string[]): SourcePayload.Type {
  const header = 'campaign_id,clickid,type,datetime,country';
  const csv = [header, ...dataRows].join('\n');
  return {
    'fileId': fileId,
    'fileName': `${fileId}.csv`,
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csv.length,
    'source': new Blob([csv], { 'type': 'text/csv' }),
    'uploadedAt': Date.now()
  };
}

/**
 * Count distinct subjects in the data graph.
 * Returns 0 for an empty graph or a failed query.
 */
async function countDataGraphSubjects(
  graphStore: Awaited<ReturnType<typeof runIngest>>['graphStore']
): Promise<number> {
  const query = [
    'SELECT (COUNT(DISTINCT ?s) AS ?count)',
    'WHERE { GRAPH <urn:leadography:graph:data> { ?s ?p ?o } }'
  ].join(' ');
  const result = await graphStore.sparqlSelect(query);
  if (!result.success || result.data === null || result.data.length === 0) {
    return 0;
  }
  const countStr = result.data[0]?.bindings['count']?.value ?? '0';
  return parseInt(countStr, 10);
}

// ── (a) Two uploads accumulate ────────────────────────────────────────────────

describe('(a) two sequential uploads accumulate into the same graph', () => {
  it('record count after two uploads exceeds record count after one upload', async () => {
    const services = Services.build();

    const source1 = makeRedtrackSource('upload-a', [
      'CAMP001,CLICK001,click,2024-01-15T10:30:00Z,US',
      'CAMP001,CLICK002,click,2024-01-15T11:30:00Z,US'
    ]);

    await runIngest({ 'services': services, 'sources': [source1] });
    const countAfterFirst = await countDataGraphSubjects(services.graphStore);

    const source2 = makeRedtrackSource('upload-b', [
      'CAMP002,CLICK003,click,2024-01-16T10:30:00Z,US',
      'CAMP002,CLICK004,click,2024-01-16T11:30:00Z,US'
    ]);

    await runIngest({ 'services': services, 'sources': [source2] });
    const countAfterBoth = await countDataGraphSubjects(services.graphStore);

    assert.ok(
      countAfterFirst > 0,
      `first upload should produce at least one subject (got ${String(countAfterFirst)})`
    );
    assert.ok(
      countAfterBoth > countAfterFirst,
      `count after two uploads (${String(countAfterBoth)}) must exceed count after one upload (${String(countAfterFirst)})`
    );
  });
});

// ── (b) RecordRegistry cap eviction ──────────────────────────────────────────

describe('(b) RecordRegistry cap eviction', () => {
  it('excess() is 0 at cap, 1 above cap; evictOldest() removes FIFO', () => {
    const cap = 3;
    const registry = new RecordRegistry(cap);

    registry.add('urn:record:a');
    registry.add('urn:record:b');
    registry.add('urn:record:c');

    assert.equal(
      registry.excess(),
      0,
      'excess() must be 0 when registry is exactly at cap'
    );

    registry.add('urn:record:d');

    assert.equal(
      registry.excess(),
      1,
      'excess() must be 1 when one record over cap'
    );

    const evicted = registry.evictOldest();

    assert.equal(
      evicted,
      'urn:record:a',
      'evictOldest() must return the oldest (insertion-order) IRI'
    );
    assert.equal(
      registry.excess(),
      0,
      'excess() must be 0 after evicting one record'
    );
    assert.equal(
      registry.allIris().length,
      cap,
      `registry should hold exactly ${String(cap)} IRIs after eviction`
    );
  });

  it('evictOldest() returns IRIs in FIFO insertion order', () => {
    const registry = new RecordRegistry(2);

    registry.add('urn:first');
    registry.add('urn:second');
    registry.add('urn:third');
    registry.add('urn:fourth');

    assert.equal(registry.evictOldest(), 'urn:first', 'first evicted must be "urn:first"');
    assert.equal(registry.evictOldest(), 'urn:second', 'second evicted must be "urn:second"');
    assert.equal(registry.evictOldest(), 'urn:third', 'third evicted must be "urn:third"');
    assert.equal(registry.evictOldest(), 'urn:fourth', 'fourth evicted must be "urn:fourth"');
    assert.equal(registry.evictOldest(), null, 'evictOldest() returns null on empty registry');
  });
});

// ── (c) RecordRegistry.clear() ────────────────────────────────────────────────

describe('(c) RecordRegistry.clear() empties the registry', () => {
  it('excess() is 0 and evictOldest() returns null after clear()', () => {
    const registry = new RecordRegistry(3);

    registry.add('urn:record:x');
    registry.add('urn:record:y');
    registry.add('urn:record:z');
    registry.add('urn:record:overflow');

    assert.ok(registry.excess() > 0, 'registry should be over cap before clear()');

    registry.clear();

    assert.equal(
      registry.excess(),
      0,
      'excess() must be 0 after clear()'
    );
    assert.equal(
      registry.evictOldest(),
      null,
      'evictOldest() must return null on empty registry after clear()'
    );
  });
});

// ── (d) Enriched fields in data graph after ingest ────────────────────────────
//
// Generates a small realistic bundle via Generators.generateBundle() so the
// records include enough vendor fields (timestamp, geo) for full enrichment.
// ProjectEnrichmentNode (added in Wave 2) is what causes these predicates to
// land in the data graph — without it, project-quads runs before enrichment
// and the enriched values are never written to quads.

describe('(d) enrichment predicates appear in data graph after ingest', () => {
  it('localHour, latitude, longitude predicates land in the data graph', async () => {
    const bundle = await Generators.generateBundle({ 'options': { 'count': 50, 'seed': 9 } });
    const sources: SourcePayload.Type[] = bundle.map((exp) => {
      return {
        'fileId': `enrich-d-${exp.platform}`,
        'fileName': exp.filename,
        'formatHint': exp.format as SourcePayload.FormatHintType,
        'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
        'sizeBytes': exp.bytes.byteLength,
        'source': new Blob([exp.bytes]),
        'uploadedAt': Date.now()
      };
    });

    const { graphStore } = await runIngest({ 'sources': sources });

    const localHourPred = 'urn:leadography:predicate:localHour';
    const latitudePred = 'urn:leadography:predicate:latitude';
    const longitudePred = 'urn:leadography:predicate:longitude';

    for (const pred of [localHourPred, latitudePred, longitudePred]) {
      const query = [
        `SELECT ?s WHERE {`,
        `  GRAPH <urn:leadography:graph:data> {`,
        `    ?s <${pred}> ?o .`,
        `  }`,
        `} LIMIT 1`
      ].join(' ');

      const result = await graphStore.sparqlSelect(query);
      assert.ok(
        result.success && result.data !== null && result.data.length > 0,
        `predicate <${pred}> must appear in the data graph after ingest`
      );
    }
  });
});

// ── (f) Geohash predicate in data graph + parity with encoder ─────────────────
//
// Verifies that the geohash-4 value stored by ProjectEnrichmentNode matches
// what ScoreRecordNode and drilldownFromGraph would compute independently from
// the same lat/lng pair — i.e. the critical correctness invariant is preserved
// end-to-end through the ingest pipeline.

describe('(f) geohash predicate lands in data graph with parity to encoder', () => {
  it('geohash predicate appears in the data graph after ingest of a bundle with coordinates', async () => {
    const bundle = await Generators.generateBundle({ 'options': { 'count': 50, 'seed': 9 } });
    const sources: SourcePayload.Type[] = bundle.map((exp) => {
      return {
        'fileId': `geohash-f-${exp.platform}`,
        'fileName': exp.filename,
        'formatHint': exp.format as SourcePayload.FormatHintType,
        'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
        'sizeBytes': exp.bytes.byteLength,
        'source': new Blob([exp.bytes]),
        'uploadedAt': Date.now()
      };
    });

    const { graphStore } = await runIngest({ 'sources': sources });

    const geohashPred = 'urn:leadography:predicate:geohash';

    // Assert the predicate exists
    const existsQuery = [
      `SELECT ?s ?geohash WHERE {`,
      `  GRAPH <urn:leadography:graph:data> {`,
      `    ?s <${geohashPred}> ?geohash .`,
      `  }`,
      `} LIMIT 1`
    ].join(' ');

    const existsResult = await graphStore.sparqlSelect(existsQuery);
    assert.ok(
      existsResult.success && existsResult.data !== null && existsResult.data.length > 0,
      `predicate <${geohashPred}> must appear in the data graph after ingest`
    );

    // Parity: fetch a record that has both lat and geohash; verify stored geohash === Geohash.encode(lat,lng,4)
    const latitudePred = 'urn:leadography:predicate:latitude';
    const longitudePred = 'urn:leadography:predicate:longitude';

    const parityQuery = [
      `SELECT ?s ?lat ?lng ?geohash WHERE {`,
      `  GRAPH <urn:leadography:graph:data> {`,
      `    ?s <${latitudePred}> ?lat ;`,
      `       <${longitudePred}> ?lng ;`,
      `       <${geohashPred}> ?geohash .`,
      `  }`,
      `} LIMIT 1`
    ].join(' ');

    const parityResult = await graphStore.sparqlSelect(parityQuery);
    if (parityResult.success && parityResult.data !== null && parityResult.data.length > 0) {
      const row = parityResult.data[0]!;
      const lat = parseFloat(row.bindings['lat']?.value ?? '');
      const lng = parseFloat(row.bindings['lng']?.value ?? '');
      const storedGeohash = row.bindings['geohash']?.value ?? '';
      const expectedGeohash = Number.isFinite(lat) && Number.isFinite(lng)
        ? Geohash.encode(lat, lng, 4)
        : '0000';

      assert.equal(
        storedGeohash,
        expectedGeohash,
        `stored geohash "${storedGeohash}" must match Geohash.encode(${String(lat)},${String(lng)},4)="${expectedGeohash}"`
      );
    }
  });
});

// ── (e) Insights preset runs and returns rows ─────────────────────────────────

describe('(e) Insights.run returns expected shape', () => {
  it('result has columns (non-empty) and rows (array) for the first preset', async () => {
    const presets = Insights.list();
    assert.ok(presets.length > 0, 'Insights.list() must return at least one preset');

    const firstPresetId = presets[0]!.id;
    const services = Services.build();

    const result = await Insights.run({
      'graphStore': services.graphStore,
      'preset': firstPresetId
    });

    assert.ok(
      Array.isArray(result.columns),
      'result.columns must be an array'
    );
    assert.ok(
      result.columns.length > 0,
      `result.columns must be non-empty for preset "${firstPresetId}"`
    );
    assert.ok(
      Array.isArray(result.rows),
      'result.rows must be an array'
    );
    // result.rows may be empty (empty graph) — shape is the only invariant.
    for (const col of result.columns) {
      assert.equal(
        typeof col,
        'string',
        `each column must be a string (got ${typeof col})`
      );
    }
  });
});
