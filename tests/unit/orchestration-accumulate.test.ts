/**
 * orchestration-accumulate.test.ts — Parameterized scenario-loop integration test.
 *
 * Runs 10 scenarios with varying seed/count/platform-subset and sequential-upload
 * count through real ingest (no mocks) and asserts the following invariants for
 * every scenario:
 *
 *   (a) Sequential ingests on the same Services instance accumulate records —
 *       quad count after each upload strictly exceeds the count after the
 *       previous upload. Parameterized over 2 and 3 sequential uploads; the
 *       monotonic invariant is checked across ALL upload boundaries.
 *   (d) Enrichment predicates (localHour, latitude, longitude) appear in the
 *       data graph after ingest. Asserted only for scenarios whose platform mix
 *       is known to produce datetime+country data the pipeline can resolve
 *       (confirmed: hubspot, highlevel, mailchimp). Scenarios without a
 *       confirmed enrichment platform omit this assertion.
 *   (f) Geohash parity: the geohash stored in the graph equals
 *       Geohash.encode(lat, lng, 3) computed independently from the same
 *       coordinates (precision 3, ~630 km cells). Asserted only for
 *       enrichment-capable scenarios (same gate as (d)).
 *   (e) Insights.run over the accumulated store returns a well-formed result
 *       (columns non-empty, rows array). Asserted for every scenario.
 *
 * RecordRegistry cap-eviction micro-tests are intentionally absent:
 * the real cap is 10 000, which 150–500 records per scenario cannot reach
 * behaviourally. Those internal contract tests belong in a dedicated unit file.
 *
 * Run: npx tsx --test tests/unit/orchestration-accumulate.test.ts
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Geohash } from '../../src/dimensions/geohash.js';
import { Generators } from '../../src/generators/index.js';
import { Insights } from '../../src/insights/Insights.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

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

/**
 * Convert a generated export bundle to ingest-ready SourcePayload array.
 * `prefix` is prepended to each platform name to form a unique fileId.
 */
function sourcesFromBundle(
  bundle: Awaited<ReturnType<typeof Generators.generateBundle>>,
  prefix: string
): SourcePayload.Type[] {
  return bundle.map((exp) => ({
    'fileId': `${prefix}-${exp.platform}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));
}

// ── Scenario definitions ───────────────────────────────────────────────────────

type ScenarioSpec = {
  /** Human-readable identifier used in assertion messages. */
  readonly label: string;
  /** Base RNG seed. Each upload N receives seed + (N - 1). */
  readonly seed: number;
  /** Records generated per platform per upload. */
  readonly count: number;
  /** Platform subset to include in every upload for this scenario. */
  readonly platforms: readonly PlatformId.Type[];
  /**
   * Number of sequential uploads to perform against the same Services instance.
   * Monotonic accumulation is verified across every upload boundary.
   */
  readonly uploads: 2 | 3;
  /**
   * Whether this scenario's platform mix is known to produce all four
   * enrichment predicates (localHour, latitude, longitude, geohash).
   * Only hubspot, highlevel, and mailchimp have been confirmed to do so.
   * Set false to suppress the enrichment and geohash assertions.
   */
  readonly hasEnrichment: boolean;
};

const SCENARIOS: readonly ScenarioSpec[] = [
  // ── 2-upload · with enrichment ────────────────────────────────────────────

  {
    // highlevel produces all four enrichment predicates; google and redtrack
    // broaden the mix. highlevel is the invariant anchor for this subset.
    'label': 'seed-42-count-200-highlevel-google-redtrack',
    'seed': 42,
    'count': 200,
    'platforms': ['highlevel', 'google', 'redtrack'],
    'uploads': 2,
    'hasEnrichment': true
  },
  {
    // mailchimp produces all four enrichment predicates; cake, taboola, tiktok
    // add coverage for affiliate/DSP/social formats.
    'label': 'seed-77-count-350-mailchimp-cake-taboola-tiktok',
    'seed': 77,
    'count': 350,
    'platforms': ['mailchimp', 'cake', 'taboola', 'tiktok'],
    'uploads': 2,
    'hasEnrichment': true
  },
  {
    // hubspot produces all four enrichment predicates; klaviyo, meta, everflow,
    // tune cover CRM/ad-network/affiliate/TUNE formats.
    'label': 'seed-123-count-500-hubspot-klaviyo-meta-everflow-tune',
    'seed': 123,
    'count': 500,
    'platforms': ['hubspot', 'klaviyo', 'meta', 'everflow', 'tune'],
    'uploads': 2,
    'hasEnrichment': true
  },
  {
    // hubspot + highlevel together; smaller count exercises the lower boundary
    // of the accumulation invariant for a two-enrichment-source mix.
    'label': 'seed-999-count-300-highlevel-hubspot',
    'seed': 999,
    'count': 300,
    'platforms': ['highlevel', 'hubspot'],
    'uploads': 2,
    'hasEnrichment': true
  },

  // ── 2-upload · no enrichment ──────────────────────────────────────────────

  {
    // Non-enrichment mix: affiliate + DSP + search. Verifies accumulation and
    // Insights shape without relying on the datetime+country pipeline.
    'label': 'seed-200-count-150-cake-taboola-google',
    'seed': 200,
    'count': 150,
    'platforms': ['cake', 'taboola', 'google'],
    'uploads': 2,
    'hasEnrichment': false
  },
  {
    // Ad-network mix (redtrack, meta, tiktok) — no confirmed enrichment source.
    'label': 'seed-321-count-250-redtrack-meta-tiktok',
    'seed': 321,
    'count': 250,
    'platforms': ['redtrack', 'meta', 'tiktok'],
    'uploads': 2,
    'hasEnrichment': false
  },

  // ── 3-upload · with enrichment ────────────────────────────────────────────

  {
    // mailchimp anchors enrichment; redtrack and google extend the mix.
    // Three sequential uploads verify the monotonic invariant across two
    // boundary transitions (after-1 < after-2 < after-3).
    'label': 'seed-555-count-200-mailchimp-redtrack-google-3up',
    'seed': 555,
    'count': 200,
    'platforms': ['mailchimp', 'redtrack', 'google'],
    'uploads': 3,
    'hasEnrichment': true
  },
  {
    // hubspot anchors enrichment; cake and taboola add affiliate/DSP coverage.
    'label': 'seed-777-count-300-hubspot-cake-taboola-3up',
    'seed': 777,
    'count': 300,
    'platforms': ['hubspot', 'cake', 'taboola'],
    'uploads': 3,
    'hasEnrichment': true
  },

  // ── 3-upload · no enrichment ──────────────────────────────────────────────

  {
    // Affiliate/TUNE/CRM platforms that produce no confirmed enrichment quads.
    // Three uploads verify the accumulation invariant for non-enrichment formats.
    'label': 'seed-888-count-150-everflow-tune-klaviyo-3up',
    'seed': 888,
    'count': 150,
    'platforms': ['everflow', 'tune', 'klaviyo'],
    'uploads': 3,
    'hasEnrichment': false
  },
  {
    // Social/ad-network mix across three uploads.
    'label': 'seed-1337-count-250-meta-tiktok-redtrack-3up',
    'seed': 1337,
    'count': 250,
    'platforms': ['meta', 'tiktok', 'redtrack'],
    'uploads': 3,
    'hasEnrichment': false
  }
];

// ── Per-scenario accumulated state (set in before(), read in each it()) ────────

type ScenarioState = {
  readonly graphStore: Awaited<ReturnType<typeof runIngest>>['graphStore'];
  /**
   * Subject counts after each sequential upload.
   * counts[0] = after upload 1, counts[1] = after upload 2, etc.
   * Length matches scenario.uploads.
   */
  readonly counts: readonly number[];
};

// ── Parameterized scenario loop ────────────────────────────────────────────────

for (const scenario of SCENARIOS) {
  describe(`scenario [${scenario.label}]`, () => {
    // Definite-assignment assertion: populated by before() before any it() runs.
    let state!: ScenarioState;

    before(async () => {
      const services = Services.build();
      const counts: number[] = [];

      for (let uploadNum = 1; uploadNum <= scenario.uploads; uploadNum++) {
        // Each upload receives a unique seed offset to produce a distinct record
        // set while keeping the same platform mix and file schema.
        const bundle = await Generators.generateBundle({
          'options': { 'count': scenario.count, 'seed': scenario.seed + uploadNum - 1 },
          'platforms': [...scenario.platforms]
        });
        await runIngest({
          'services': services,
          'sources': sourcesFromBundle(bundle, `batch${String(uploadNum)}`)
        });
        counts.push(await countDataGraphSubjects(services.graphStore));
      }

      state = {
        'graphStore': services.graphStore,
        'counts': counts
      };
    });

    // ── (a) Accumulation ─────────────────────────────────────────────────────

    it('(a) sequential ingests accumulate — quad count strictly increases at every boundary', () => {
      assert.ok(
        state.counts[0] !== undefined && state.counts[0] > 0,
        `[${scenario.label}] first ingest must produce at least one subject ` +
        `(got ${String(state.counts[0])})`
      );
      for (let i = 1; i < state.counts.length; i++) {
        const prev = state.counts[i - 1]!;
        const curr = state.counts[i]!;
        assert.ok(
          curr > prev,
          `[${scenario.label}] count after upload ${String(i + 1)} (${String(curr)}) ` +
          `must exceed count after upload ${String(i)} (${String(prev)})`
        );
      }
    });

    // ── (d) Enrichment predicates — only for confirmed enrichment scenarios ──

    if (scenario.hasEnrichment) {
      it('(d) enrichment predicates land in data graph — localHour, latitude, longitude', async () => {
        const predicates = [
          'urn:leadography:predicate:localHour',
          'urn:leadography:predicate:latitude',
          'urn:leadography:predicate:longitude'
        ] as const;

        for (const pred of predicates) {
          const query = [
            `SELECT ?s WHERE {`,
            `  GRAPH <urn:leadography:graph:data> {`,
            `    ?s <${pred}> ?o .`,
            `  }`,
            `} LIMIT 1`
          ].join(' ');

          const result = await state.graphStore.sparqlSelect(query);
          assert.ok(
            result.success && result.data !== null && result.data.length > 0,
            `[${scenario.label}] predicate <${pred}> must appear in the data graph after ingest`
          );
        }
      });

      // ── (f) Geohash parity ───────────────────────────────────────────────

      it('(f) geohash predicate exists in data graph and matches encoder output', async () => {
        const geohashPred = 'urn:leadography:predicate:geohash';
        const latitudePred = 'urn:leadography:predicate:latitude';
        const longitudePred = 'urn:leadography:predicate:longitude';

        // Assert the geohash predicate is present at all.
        const existsQuery = [
          `SELECT ?s WHERE {`,
          `  GRAPH <urn:leadography:graph:data> {`,
          `    ?s <${geohashPred}> ?o .`,
          `  }`,
          `} LIMIT 1`
        ].join(' ');
        const existsResult = await state.graphStore.sparqlSelect(existsQuery);
        assert.ok(
          existsResult.success && existsResult.data !== null && existsResult.data.length > 0,
          `[${scenario.label}] predicate <${geohashPred}> must appear in the data graph after ingest`
        );

        // Parity: fetch one record that has lat, lng, and geohash; verify the
        // stored geohash equals Geohash.encode(lat, lng, 3) independently.
        // Precision 3 (~630 km cells) is the shared constant used by
        // EnrichGeoNode and ScoreRecordNode after the bucket-fragmentation fix.
        const parityQuery = [
          `SELECT ?s ?lat ?lng ?geohash WHERE {`,
          `  GRAPH <urn:leadography:graph:data> {`,
          `    ?s <${latitudePred}> ?lat ;`,
          `       <${longitudePred}> ?lng ;`,
          `       <${geohashPred}> ?geohash .`,
          `  }`,
          `} LIMIT 1`
        ].join(' ');
        const parityResult = await state.graphStore.sparqlSelect(parityQuery);
        if (parityResult.success && parityResult.data !== null && parityResult.data.length > 0) {
          const row = parityResult.data[0]!;
          const lat = parseFloat(row.bindings['lat']?.value ?? '');
          const lng = parseFloat(row.bindings['lng']?.value ?? '');
          const storedGeohash = row.bindings['geohash']?.value ?? '';
          const expectedGeohash = Number.isFinite(lat) && Number.isFinite(lng)
            ? Geohash.encode(lat, lng, 3)
            : '000';
          assert.equal(
            storedGeohash,
            expectedGeohash,
            `[${scenario.label}] stored geohash "${storedGeohash}" must match ` +
            `Geohash.encode(${String(lat)},${String(lng)},3)="${expectedGeohash}"`
          );
        }
      });
    }

    // ── (e) Insights shape ───────────────────────────────────────────────────

    it('(e) Insights.run returns well-formed result — columns non-empty, rows array', async () => {
      const presets = Insights.list();
      assert.ok(presets.length > 0, 'Insights.list() must return at least one preset');

      const firstPresetId = presets[0]!.id;
      const result = await Insights.run({
        'graphStore': state.graphStore,
        'preset': firstPresetId
      });

      assert.ok(
        Array.isArray(result.columns),
        `[${scenario.label}] result.columns must be an array`
      );
      assert.ok(
        result.columns.length > 0,
        `[${scenario.label}] result.columns must be non-empty for preset "${firstPresetId}"`
      );
      assert.ok(
        Array.isArray(result.rows),
        `[${scenario.label}] result.rows must be an array`
      );
      for (const col of result.columns) {
        assert.equal(
          typeof col,
          'string',
          `[${scenario.label}] each column must be a string (got ${typeof col})`
        );
      }
    });
  });
}
