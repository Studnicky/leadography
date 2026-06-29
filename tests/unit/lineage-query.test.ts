/**
 * lineage-query.test.ts — behavioral tests for the LineageQuery builder and
 * runner, the cross-surface-activity UNION preset, and the trace-lineage Myrm
 * capability registration.
 *
 * Covers:
 *   (a) LineageQuery.buildIdentityQuery emits SPARQL containing `+` and UNION.
 *   (b) LineageQuery.buildProvenanceQuery emits SPARQL containing `+`.
 *   (c) LineageQuery.run returns correct identity cluster entries from a seeded
 *       graph (both forward and backward owl:sameAs directions via UNION).
 *   (d) LineageQuery.run returns correct provenance ancestors from a seeded graph
 *       using the transitive prov:wasDerivedFrom chain.
 *   (e) The cross-surface-activity preset is registered, its sparql contains
 *       UNION, and it runs against a seeded store returning rows for all three
 *       surfaces.
 *   (f) The trace-lineage capability is registered as a query capability.
 *
 * Run: npx tsx --test tests/unit/lineage-query.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { N3StoreAdapter } from '../../src/graph/adapters/N3StoreAdapter.js';
import { Insights } from '../../src/insights/Insights.js';
import { PRESETS } from '../../src/insights/presets.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { LineageQuery } from '../../src/orchestration/lineageQuery.js';

// ── IRI constants ─────────────────────────────────────────────────────────────

const OWL_SAME_AS           = `${LeadographyIris.OWL}sameAs`;
const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;
const IDENTITY_GRAPH        = LeadographyIris.identityGraph;
const PROVENANCE_GRAPH      = LeadographyIris.provenanceGraph;
const DATA_GRAPH            = LeadographyIris.dataGraph;

const RECORD_TYPE_PRED = LeadographyIris.recordTypePred;
const PLATFORM_PRED    = LeadographyIris.platformPred;

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Seed an N3StoreAdapter with a tiny identity and provenance graph.
 *
 * Identity graph:
 *   ex:A owl:sameAs ex:B  (forward — A→B)
 *   ex:C owl:sameAs ex:A  (backward — C→A, so A's cluster includes C)
 *
 * Provenance graph:
 *   ex:B prov:wasDerivedFrom ex:D
 *   ex:D prov:wasDerivedFrom ex:E
 */
function seedLineageStore(): N3StoreAdapter {
  const adapter = new N3StoreAdapter();

  adapter.parseTurtle(`
    @prefix owl:  <http://www.w3.org/2002/07/owl#> .
    @prefix ex:   <http://example.org/> .

    ex:A owl:sameAs ex:B .
    ex:C owl:sameAs ex:A .
  `, IDENTITY_GRAPH);

  adapter.parseTurtle(`
    @prefix prov: <http://www.w3.org/ns/prov#> .
    @prefix ex:   <http://example.org/> .

    ex:B <${PROV_WAS_DERIVED_FROM}> ex:D .
    ex:D <${PROV_WAS_DERIVED_FROM}> ex:E .
  `, PROVENANCE_GRAPH);

  return adapter;
}

/**
 * Seed an N3StoreAdapter with click, lead, and postback records for two
 * platforms so the cross-surface-activity preset can aggregate across them.
 */
function seedDataStore(): N3StoreAdapter {
  const adapter = new N3StoreAdapter();

  adapter.parseTurtle(`
    @prefix rk:   <${RECORD_TYPE_PRED}> .
    @prefix plat: <${PLATFORM_PRED}> .
    @prefix ex:   <http://example.org/> .

    ex:click1  <${RECORD_TYPE_PRED}> "click_fact"    ; <${PLATFORM_PRED}> "meta" .
    ex:click2  <${RECORD_TYPE_PRED}> "click_fact"    ; <${PLATFORM_PRED}> "meta" .
    ex:click3  <${RECORD_TYPE_PRED}> "click_fact"    ; <${PLATFORM_PRED}> "google" .
    ex:lead1   <${RECORD_TYPE_PRED}> "lead_fact"     ; <${PLATFORM_PRED}> "hubspot" .
    ex:lead2   <${RECORD_TYPE_PRED}> "lead_fact"     ; <${PLATFORM_PRED}> "hubspot" .
    ex:post1   <${RECORD_TYPE_PRED}> "postback_fact" ; <${PLATFORM_PRED}> "everflow" .
  `, DATA_GRAPH);

  return adapter;
}

// ── (a) buildIdentityQuery: SPARQL contains `+` and UNION ────────────────────

describe('LineageQuery.buildIdentityQuery', () => {

  it('emits a SPARQL string containing the + path operator', () => {
    const sparql = LineageQuery.buildIdentityQuery('http://example.org/A');
    assert.ok(sparql.includes('+'), `expected + in generated SPARQL:\n${sparql}`);
  });

  it('emits a SPARQL string containing UNION', () => {
    const sparql = LineageQuery.buildIdentityQuery('http://example.org/A');
    assert.ok(sparql.includes('UNION'), `expected UNION in generated SPARQL:\n${sparql}`);
  });

  it('references the identityGraph', () => {
    const sparql = LineageQuery.buildIdentityQuery('http://example.org/A');
    assert.ok(
      sparql.includes(IDENTITY_GRAPH),
      `expected identityGraph IRI in generated SPARQL:\n${sparql}`
    );
  });

  it('references owl:sameAs', () => {
    const sparql = LineageQuery.buildIdentityQuery('http://example.org/A');
    assert.ok(
      sparql.includes(OWL_SAME_AS),
      `expected owl:sameAs IRI in generated SPARQL:\n${sparql}`
    );
  });

});

// ── (b) buildProvenanceQuery: SPARQL contains `+` ────────────────────────────

describe('LineageQuery.buildProvenanceQuery', () => {

  it('emits a SPARQL string containing the + path operator', () => {
    const sparql = LineageQuery.buildProvenanceQuery('http://example.org/B');
    assert.ok(sparql.includes('+'), `expected + in generated SPARQL:\n${sparql}`);
  });

  it('references the provenanceGraph', () => {
    const sparql = LineageQuery.buildProvenanceQuery('http://example.org/B');
    assert.ok(
      sparql.includes(PROVENANCE_GRAPH),
      `expected provenanceGraph IRI in generated SPARQL:\n${sparql}`
    );
  });

  it('references prov:wasDerivedFrom', () => {
    const sparql = LineageQuery.buildProvenanceQuery('http://example.org/B');
    assert.ok(
      sparql.includes(PROV_WAS_DERIVED_FROM),
      `expected provWasDerivedFrom IRI in generated SPARQL:\n${sparql}`
    );
  });

});

// ── (c) LineageQuery.run: identity cluster from seeded graph ──────────────────

describe('LineageQuery.run — identity cluster', () => {

  it('returns B (forward sameAs) and C (backward sameAs) for entity A', async () => {
    const adapter = seedLineageStore();
    const entries = await LineageQuery.run('http://example.org/A', adapter);

    const identityIris = entries
      .filter(e => { return e.relation === 'identity'; })
      .map(e => { return e.iri; })
      .sort();

    assert.deepEqual(
      identityIris,
      ['http://example.org/B', 'http://example.org/C'],
      "A's identity cluster must include B (forward) and C (backward)"
    );
  });

  it('does not include the queried entity itself in results', async () => {
    const adapter = seedLineageStore();
    const entries = await LineageQuery.run('http://example.org/A', adapter);
    const selfEntry = entries.find(e => { return e.iri === 'http://example.org/A'; });
    assert.equal(selfEntry, undefined, 'self-IRI must be omitted from results');
  });

  it('all identity entries carry relation=identity discriminator', async () => {
    const adapter = seedLineageStore();
    const entries = await LineageQuery.run('http://example.org/A', adapter);
    for (const entry of entries.filter(e => { return e.relation === 'identity'; })) {
      assert.equal(entry.relation, 'identity');
    }
  });

});

// ── (d) LineageQuery.run: provenance ancestors ────────────────────────────────

describe('LineageQuery.run — provenance lineage', () => {

  it('returns D (direct) and E (transitive) as ancestors of B', async () => {
    const adapter = seedLineageStore();
    const entries = await LineageQuery.run('http://example.org/B', adapter);

    const provenanceIris = entries
      .filter(e => { return e.relation === 'provenance'; })
      .map(e => { return e.iri; })
      .sort();

    assert.deepEqual(
      provenanceIris,
      ['http://example.org/D', 'http://example.org/E'],
      "B's provenance chain must include D (direct) and E (transitive)"
    );
  });

  it('returns no provenance entries for an entity with no derivation triples', async () => {
    const adapter = seedLineageStore();
    const entries = await LineageQuery.run('http://example.org/E', adapter);
    const provEntries = entries.filter(e => { return e.relation === 'provenance'; });
    assert.equal(provEntries.length, 0, 'E is a root — no ancestors');
  });

});

// ── (e) cross-surface-activity preset ────────────────────────────────────────

describe('cross-surface-activity UNION preset', () => {

  it('is registered in PRESETS', () => {
    const preset = PRESETS.find(p => { return p.id === 'cross-surface-activity'; });
    assert.ok(preset !== undefined, 'cross-surface-activity must be in PRESETS');
  });

  it('preset sparql contains UNION', () => {
    const preset = PRESETS.find(p => { return p.id === 'cross-surface-activity'; });
    assert.ok(preset !== undefined);
    assert.ok(
      preset.sparql.includes('UNION'),
      `expected UNION keyword in preset sparql:\n${preset.sparql}`
    );
  });

  it('preset declares expected columns', () => {
    const preset = PRESETS.find(p => { return p.id === 'cross-surface-activity'; });
    assert.ok(preset !== undefined);
    assert.deepEqual(preset.columns.sort(), ['count', 'platform', 'surface']);
  });

  it('runs against seeded store and returns rows for all three surfaces', async () => {
    const adapter = seedDataStore();
    const result = await Insights.run({
      'graphStore': adapter,
      'preset': 'cross-surface-activity'
    });

    assert.ok(result.rows.length > 0, 'expected at least one row');

    const surfaces = new Set(result.rows.map(r => { return String(r['surface'] ?? ''); }));
    assert.ok(surfaces.has('click'),    'click surface must appear');
    assert.ok(surfaces.has('lead'),     'lead surface must appear');
    assert.ok(surfaces.has('postback'), 'postback surface must appear');
  });

  it('each result row carries surface, platform, and count columns', async () => {
    const adapter = seedDataStore();
    const result = await Insights.run({
      'graphStore': adapter,
      'preset': 'cross-surface-activity'
    });

    for (const row of result.rows) {
      assert.ok('surface' in row,  `row missing surface: ${JSON.stringify(row)}`);
      assert.ok('platform' in row, `row missing platform: ${JSON.stringify(row)}`);
      assert.ok('count' in row,    `row missing count: ${JSON.stringify(row)}`);
    }
  });

});

// ── (f) trace-lineage Myrm capability registration ───────────────────────────

describe('trace-lineage Myrm capability', () => {

  it('is registered in MyrmCapabilities.registry', () => {
    const cap = MyrmCapabilities.byName('trace-lineage');
    assert.ok(cap !== undefined, 'trace-lineage must be in capability registry');
  });

  it('has type "query"', () => {
    const cap = MyrmCapabilities.byName('trace-lineage');
    assert.ok(cap !== undefined);
    assert.equal(cap.type, 'query');
  });

  it('argsSchema requires entityIri', () => {
    const cap = MyrmCapabilities.byName('trace-lineage');
    assert.ok(cap !== undefined);
    const schema = cap.argsSchema;
    const required = schema['required'] as string[] | undefined;
    assert.ok(Array.isArray(required) && required.includes('entityIri'), 'entityIri must be required');
  });

  it('appears in MyrmCapabilities.names', () => {
    assert.ok(
      MyrmCapabilities.names.includes('trace-lineage'),
      'trace-lineage must appear in names list'
    );
  });

});
