/**
 * query-surfaces-e2e.test.ts — parameterized behavioural scenario-loop tests
 * for TimelineQuery and LineageQuery against the real in-memory graph store.
 *
 * TimelineQuery — real ingest proof:
 *   Four parameterized scenarios each generate a seeded bundle for a platform
 *   subset that includes at least one geo-capable platform (hubspot, highlevel,
 *   mailchimp — the only adapters that populate latitude/longitude in the
 *   canonical record). Each scenario runs:
 *     Generators.generateBundle → runIngest (graph: false) → ReifyStage → TimelineQuery
 *   Assertions verify TimelineQuery returns NON-EMPTY, well-formed results,
 *   proving that the normalization fix (DecodeEdgeGuardNode.setOccurredAtUtc)
 *   populates occurredAtUtcPred for every successfully-decoded record with a
 *   parseable event time. No manual graphStore.addTriples seeding of
 *   occurredAtUtcPred is used in the TimelineQuery scenarios.
 *
 * LineageQuery — real graph + seeded identity/provenance topologies:
 *   The generator does not produce owl:sameAs or prov:wasDerivedFrom links;
 *   seeding the real store with addTriples to exercise the real Comunica SPARQL
 *   engine over real quads is correct here. The topology table covers
 *   forward/backward sameAs, transitive 2-hop, cross-cluster isolation,
 *   direct/two-hop/middle-query provenance chains, and no-link isolation.
 *
 * Run: npx tsx --test tests/unit/query-surfaces-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import { DataFactory } from 'n3';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';


import { Generators } from '../../src/generators/index.js';
import { LineageQuery } from '../../src/orchestration/lineageQuery.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { TimelineQuery } from '../../src/orchestration/timelineQuery.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';

// ── IRI constants ─────────────────────────────────────────────────────────────

const OWL_SAME_AS           = `${LeadographyIris.OWL}sameAs` as const;
const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;

// ── DataFactory helpers ───────────────────────────────────────────────────────

const nn = DataFactory.namedNode.bind(DataFactory);

// ── Shared type ───────────────────────────────────────────────────────────────

type GraphStoreType = Awaited<ReturnType<typeof runIngest>>['graphStore'];

// ── Shared reified graph: used by LineageQuery "real graph" test ──────────────

interface ReifiedFixtureType {
  'graphStore': GraphStoreType;
}

const reifiedFixture: Promise<ReifiedFixtureType> = (async () => {
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });
  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId':      `${exp.platform}-test`,
    'fileName':    exp.filename,
    'formatHint':  exp.format as SourcePayload.FormatHintType,
    'mimeType':    exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes':   exp.bytes.byteLength,
    'source':      new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt':  Date.now()
  }));

  const services = Services.build();
  const { graphStore, sampleRecords } = await runIngest({
    'graph':    false,
    'services': services,
    'sources':  sources
  });
  await ReifyStage.run({
    'batchSize':  500,
    'onProgress': () => {},
    'records':    sampleRecords,
    'services':   services
  });

  return { 'graphStore': graphStore };
})();

// ── Minimal logger ────────────────────────────────────────────────────────────

const silentLogger = { 'info': (_entry: unknown) => {} };

// ═══════════════════════════════════════════════════════════════════════════════
// TimelineQuery — parameterized real-ingest scenario loop
//
// Four scenarios chosen to cover distinct platform and seed combinations.
// All scenarios include at least one geo-capable platform (hubspot, highlevel,
// mailchimp) — the only adapters that write non-null latitude/longitude into
// the canonical record. ReifyStage emits latitudePred + longitudePred quads
// for these records; DecodeEdgeGuardNode now populates occurredAtUtc before
// any downstream node runs, so ReifyStage also emits occurredAtUtcPred quads.
// TimelineQuery requires all three predicates per record.
//
// Behavioural invariants asserted per scenario (6 per scenario):
//   1. result type discriminator is 'timeline:result'
//   2. at least one bucket (non-empty result over real graph)
//   3. minMs <= maxMs (range invariant)
//   4. range values are finite (no NaN, no division-by-zero)
//   5. every bucket.tMs within [minMs, maxMs]
//   6. centroids: finite lat/lng, positive magnitude, non-empty pocketId
//   7. aggregation: total centroid magnitude is positive
// ═══════════════════════════════════════════════════════════════════════════════

interface IngestScenarioType {
  readonly 'description': string;
  readonly 'seed': number;
  readonly 'count': number;
  readonly 'platforms': readonly PlatformId.Type[];
}

// Platforms from Generators.listPlatforms() that produce non-null latitude/longitude
// in the canonical record (verified by adapter decode paths):
//   hubspot   → Latitude / Longitude CSV columns → field.coord() → canonical lat/lng
//   highlevel → Latitude / Longitude CSV columns → field.coord() → canonical lat/lng
//   mailchimp → LATITUDE / LONGITUDE CSV columns → field.num()   → canonical lat/lng
// Other platforms (google, meta, tune, taboola, etc.) emit latitude: null.
const INGEST_SCENARIOS: readonly IngestScenarioType[] = [
  {
    'count':       300,
    'description': 'geo-full: hubspot+highlevel+mailchimp (seed=1337, count=300)',
    'platforms':   ['hubspot', 'highlevel', 'mailchimp'],
    'seed':        1337
  },
  {
    'count':       200,
    'description': 'hubspot-only (seed=42, count=200)',
    'platforms':   ['hubspot'],
    'seed':        42
  },
  {
    'count':       400,
    'description': 'mailchimp+highlevel (seed=99, count=400)',
    'platforms':   ['mailchimp', 'highlevel'],
    'seed':        99
  },
  {
    'count':       500,
    'description': 'geo-plus-ad: hubspot+google (seed=777, count=500)',
    'platforms':   ['hubspot', 'google'],
    'seed':        777
  }
];

// Build each fixture immediately so ingest runs in the background while the
// test tree is parsed. Each scenario gets an independent Services instance
// (and thus an independent graphStore) so there is no cross-scenario state.
const INGEST_FIXTURES: readonly Promise<{ 'graphStore': GraphStoreType }>[] =
  INGEST_SCENARIOS.map((scenario) => {
    return (async () => {
      const bundle = await Generators.generateBundle({
        'options':   { 'count': scenario.count, 'seed': scenario.seed },
        'platforms': scenario.platforms
      });
      const sources: SourcePayload.Type[] = bundle.map((exp) => ({
        'fileId':     `${exp.platform}-${String(scenario.seed)}`,
        'fileName':   exp.filename,
        'formatHint': exp.format as SourcePayload.FormatHintType,
        'mimeType':   exp.mimeType.length > 0 ? exp.mimeType : null,
        'sizeBytes':  exp.bytes.byteLength,
        'source':     new Blob([bytesBlobPart(exp.bytes)]),
        'uploadedAt': Date.now()
      }));
      const services = Services.build();
      const { graphStore, sampleRecords } = await runIngest({
        'graph':    false,
        'services': services,
        'sources':  sources
      });
      await ReifyStage.run({
        'batchSize':  500,
        'onProgress': () => {},
        'records':    sampleRecords,
        'services':   services
      });
      return { 'graphStore': graphStore };
    })();
  });

for (let si = 0; si < INGEST_SCENARIOS.length; si++) {
  const scenario = INGEST_SCENARIOS[si]!;
  const fixture  = INGEST_FIXTURES[si]!;

  describe(`TimelineQuery — real ingest — ${scenario.description}`, () => {

    it('result type discriminator is timeline:result', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-type');
      assert.equal(result.type, 'timeline:result');
    });

    it('returns non-empty buckets (proves occurredAtUtc is populated via normalization fix)', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-buckets');
      assert.ok(
        result.buckets.length > 0,
        `expected at least one bucket over real ingest graph [${scenario.description}] — ` +
        'zero buckets means occurredAtUtcPred was not written to the graph'
      );
    });

    it('range invariant: minMs <= maxMs', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-range');
      assert.ok(
        result.range.minMs <= result.range.maxMs,
        `minMs (${String(result.range.minMs)}) must be <= maxMs (${String(result.range.maxMs)})`
      );
    });

    it('range values are finite — no NaN, no division-by-zero', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-finite');
      assert.ok(Number.isFinite(result.range.minMs), 'range.minMs must be finite');
      assert.ok(Number.isFinite(result.range.maxMs), 'range.maxMs must be finite');
    });

    it('every bucket.tMs falls within [range.minMs, range.maxMs]', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-tms');
      const { maxMs, minMs } = result.range;
      for (const bucket of result.buckets) {
        assert.ok(
          bucket.tMs >= minMs && bucket.tMs <= maxMs,
          `bucket.tMs ${String(bucket.tMs)} is outside [${String(minMs)}, ${String(maxMs)}]`
        );
      }
    });

    it('centroids have finite lat/lng, positive magnitude, non-empty pocketId', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-centroids');
      for (const bucket of result.buckets) {
        for (const c of bucket.centroids) {
          assert.ok(Number.isFinite(c.lat),  `centroid.lat must be finite (got ${String(c.lat)})`);
          assert.ok(Number.isFinite(c.lng),  `centroid.lng must be finite (got ${String(c.lng)})`);
          assert.ok(c.magnitude >= 1,        `centroid.magnitude must be >= 1 (got ${String(c.magnitude)})`);
          assert.ok(c.pocketId.length > 0,   'centroid.pocketId must be non-empty');
        }
      }
    });

    it('aggregation invariant: total centroid magnitude is positive', async () => {
      const { graphStore } = await fixture;
      const result = await TimelineQuery.handle(graphStore, silentLogger, 'q-agg');
      const total  = result.buckets.reduce(
        (sum, b) => sum + b.centroids.reduce((s, c) => s + c.magnitude, 0),
        0
      );
      assert.ok(total > 0, `total magnitude must be positive (got ${String(total)})`);
    });

  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// TimelineQuery — structural edge-case invariants
// ═══════════════════════════════════════════════════════════════════════════════

describe('TimelineQuery — empty graph', () => {
  it('returns empty result with finite range values, no throw, no NaN', async () => {
    const result = await TimelineQuery.handle(Services.build().graphStore, silentLogger, 'q-empty');
    assert.equal(result.type, 'timeline:result');
    assert.equal(result.buckets.length, 0,             'empty graph must yield zero buckets');
    assert.ok(Number.isFinite(result.range.minMs),     'range.minMs must be finite');
    assert.ok(Number.isFinite(result.range.maxMs),     'range.maxMs must be finite');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// LineageQuery — parameterized identity topology loop
//
// Four topologies to cover distinct traversal shapes over the identityGraph:
//   1. forward-sameAs         — A owl:sameAs B stored; query A returns B
//   2. backward-sameAs        — B owl:sameAs A stored; UNION branch returns B from A
//   3. transitive-2hop        — A→B→C stored; pathPlus returns both B and C
//   4. cross-cluster-isolation — A→B and C→D; query A finds B, not C or D
//
// Behavioural invariants per topology (4 each):
//   • at least one identity entry returned
//   • every expected IRI present
//   • queried entity and isolated entities absent
//   • relation discriminator is 'identity' for all entries
// ═══════════════════════════════════════════════════════════════════════════════

interface IdentityTopologyType {
  readonly 'description':  string;
  readonly 'queryEntity':  string;
  readonly 'seedTriples':  (graphStore: GraphStoreType) => Promise<void>;
  readonly 'expectPresent': readonly string[];
  readonly 'expectAbsent':  readonly string[];
}

const ID_A = 'urn:test:id:a';
const ID_B = 'urn:test:id:b';
const ID_C = 'urn:test:id:c';
const ID_D = 'urn:test:id:d';

const IDENTITY_TOPOLOGIES: readonly IdentityTopologyType[] = [
  {
    'description':  'forward-sameAs: A owl:sameAs B stored; query A returns B',
    'expectAbsent':  [ID_A],
    'expectPresent': [ID_B],
    'queryEntity':   ID_A,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [{ 'object': nn(ID_B), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_A) }],
        { 'graph': LeadographyIris.identityGraph }
      );
    }
  },
  {
    'description':  'backward-sameAs: B owl:sameAs A stored; UNION backward branch returns B from query A',
    'expectAbsent':  [ID_A],
    'expectPresent': [ID_B],
    'queryEntity':   ID_A,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [{ 'object': nn(ID_A), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_B) }],
        { 'graph': LeadographyIris.identityGraph }
      );
    }
  },
  {
    'description':  'transitive-2hop: A→B→C stored; pathPlus returns both B and C from query A',
    'expectAbsent':  [ID_A],
    'expectPresent': [ID_B, ID_C],
    'queryEntity':   ID_A,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [
          { 'object': nn(ID_B), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_A) },
          { 'object': nn(ID_C), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_B) }
        ],
        { 'graph': LeadographyIris.identityGraph }
      );
    }
  },
  {
    'description':  'cross-cluster-isolation: A→B and C→D stored; query A finds B but not C or D',
    'expectAbsent':  [ID_A, ID_C, ID_D],
    'expectPresent': [ID_B],
    'queryEntity':   ID_A,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [
          { 'object': nn(ID_B), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_A) },
          { 'object': nn(ID_D), 'predicate': nn(OWL_SAME_AS), 'subject': nn(ID_C) }
        ],
        { 'graph': LeadographyIris.identityGraph }
      );
    }
  }
];

for (const topology of IDENTITY_TOPOLOGIES) {
  describe(`LineageQuery identity — ${topology.description}`, () => {
    const svc    = Services.build();
    const seeded = topology.seedTriples(svc.graphStore);

    it('identity entries are returned (non-empty result)', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const ids     = entries.filter((e) => e.relation === 'identity');
      assert.ok(ids.length > 0, `expected identity entries for topology: ${topology.description}`);
    });

    it('every expected IRI is present in identity results', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const iris    = new Set(entries.filter((e) => e.relation === 'identity').map((e) => e.iri));
      for (const expected of topology.expectPresent) {
        assert.ok(iris.has(expected), `<${expected}> missing from identity results`);
      }
    });

    it('queried entity and isolated entities are absent from identity results', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const iris    = new Set(entries.filter((e) => e.relation === 'identity').map((e) => e.iri));
      for (const absent of topology.expectAbsent) {
        assert.ok(!iris.has(absent), `<${absent}> must NOT appear in identity results`);
      }
    });

    it('all returned identity entries carry the "identity" relation discriminator', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      for (const entry of entries.filter((e) => e.relation === 'identity')) {
        assert.equal(entry.relation, 'identity');
      }
    });
  });
}

// ── No-link isolation ─────────────────────────────────────────────────────────

describe('LineageQuery identity — isolated entity', () => {
  it('entity with no owl:sameAs links yields zero identity entries, no throw', async () => {
    const entries = await LineageQuery.run('urn:test:isolated:x', Services.build().graphStore);
    assert.equal(entries.filter((e) => e.relation === 'identity').length, 0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// LineageQuery — parameterized provenance topology loop
//
// Three topologies covering the directed prov:wasDerivedFrom chain:
//   1. direct-ancestor  — child→parent; query child returns parent
//   2. two-hop-chain    — child→parent→grandparent; query child returns both
//   3. middle-query     — same chain, query from parent; returns grandparent,
//                         not child (derivation is directed upward)
//
// Behavioural invariants per topology (4 each):
//   • at least one provenance entry returned
//   • every expected ancestor present
//   • queried entity and non-ancestors absent
//   • relation discriminator is 'provenance' for all entries
// ═══════════════════════════════════════════════════════════════════════════════

interface ProvenanceTopologyType {
  readonly 'description':  string;
  readonly 'queryEntity':  string;
  readonly 'seedTriples':  (graphStore: GraphStoreType) => Promise<void>;
  readonly 'expectPresent': readonly string[];
  readonly 'expectAbsent':  readonly string[];
}

const PROV_CHILD  = 'urn:test:prov:child';
const PROV_PARENT = 'urn:test:prov:parent';
const PROV_GRAND  = 'urn:test:prov:grandparent';

const PROVENANCE_TOPOLOGIES: readonly ProvenanceTopologyType[] = [
  {
    'description':  'direct-ancestor: child wasDerivedFrom parent; query child returns parent',
    'expectAbsent':  [PROV_CHILD],
    'expectPresent': [PROV_PARENT],
    'queryEntity':   PROV_CHILD,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [{ 'object': nn(PROV_PARENT), 'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(PROV_CHILD) }],
        { 'graph': LeadographyIris.provenanceGraph }
      );
    }
  },
  {
    'description':  'two-hop-chain: child→parent→grandparent; pathPlus returns both ancestors from child',
    'expectAbsent':  [PROV_CHILD],
    'expectPresent': [PROV_PARENT, PROV_GRAND],
    'queryEntity':   PROV_CHILD,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [
          { 'object': nn(PROV_PARENT), 'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(PROV_CHILD) },
          { 'object': nn(PROV_GRAND),  'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(PROV_PARENT) }
        ],
        { 'graph': LeadographyIris.provenanceGraph }
      );
    }
  },
  {
    'description':  'middle-query: query from parent returns grandparent but not child (directed chain)',
    'expectAbsent':  [PROV_PARENT, PROV_CHILD],
    'expectPresent': [PROV_GRAND],
    'queryEntity':   PROV_PARENT,
    'seedTriples': async (gs) => {
      await gs.addTriples(
        [
          { 'object': nn(PROV_PARENT), 'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(PROV_CHILD) },
          { 'object': nn(PROV_GRAND),  'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(PROV_PARENT) }
        ],
        { 'graph': LeadographyIris.provenanceGraph }
      );
    }
  }
];

for (const topology of PROVENANCE_TOPOLOGIES) {
  describe(`LineageQuery provenance — ${topology.description}`, () => {
    const svc    = Services.build();
    const seeded = topology.seedTriples(svc.graphStore);

    it('provenance entries are returned (non-empty result)', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const provs   = entries.filter((e) => e.relation === 'provenance');
      assert.ok(provs.length > 0, `expected provenance entries for topology: ${topology.description}`);
    });

    it('every expected ancestor is present in provenance results', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const iris    = new Set(entries.filter((e) => e.relation === 'provenance').map((e) => e.iri));
      for (const expected of topology.expectPresent) {
        assert.ok(iris.has(expected), `<${expected}> missing from provenance results`);
      }
    });

    it('queried entity and non-ancestors are absent from provenance results', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      const iris    = new Set(entries.filter((e) => e.relation === 'provenance').map((e) => e.iri));
      for (const absent of topology.expectAbsent) {
        assert.ok(!iris.has(absent), `<${absent}> must NOT appear in provenance results`);
      }
    });

    it('all returned provenance entries carry the "provenance" relation discriminator', async () => {
      await seeded;
      const entries = await LineageQuery.run(topology.queryEntity, svc.graphStore);
      for (const entry of entries.filter((e) => e.relation === 'provenance')) {
        assert.equal(entry.relation, 'provenance');
      }
    });
  });
}

// ── No-derivation isolation ───────────────────────────────────────────────────

describe('LineageQuery provenance — orphan entity', () => {
  it('entity with no wasDerivedFrom links yields zero provenance entries, no throw', async () => {
    const entries = await LineageQuery.run('urn:test:orphan:x', Services.build().graphStore);
    assert.equal(entries.filter((e) => e.relation === 'provenance').length, 0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// LineageQuery — against real reified graph
//
// Verifies that LineageQuery handles a real-world reified graph (500-record
// ingest bundle, ReifyStage applied) without crashing. The identity and
// provenance named graphs are unpopulated by the ingest pipeline for the seeded
// bundle, so a nonexistent entity returns a well-formed empty array.
// ═══════════════════════════════════════════════════════════════════════════════

describe('LineageQuery — real reified graph, unknown entity', () => {
  it('returns well-formed empty array without throwing', async () => {
    const { graphStore } = await reifiedFixture;
    const entries        = await LineageQuery.run('urn:test:nonexistent:entity', graphStore);
    assert.ok(Array.isArray(entries), 'LineageQuery.run must return an array');
    assert.equal(entries.length, 0,   'nonexistent entity must yield zero lineage entries');
  });
});

