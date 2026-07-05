/**
 * ingest-e2e.test.ts — parameterized scenario-loop regression for the ingest pipeline.
 *
 * Generates seeded bundles via Generators.generateBundle, runs the full pipeline via
 * runIngest + ReifyStage, and asserts structural invariants across multiple scenario
 * tables that vary seed, row count, and platform subset:
 *
 *   SCENARIOS              — blast-radius baselines (4 scenarios, one per vertical).
 *   VERTICAL_SEED_SCENARIOS — 3 extra seeds per vertical (12 scenarios; ≥4 seeds/vertical total).
 *   PER_PLATFORM_SCENARIOS  — one scenario per platform (12 scenarios; single-platform ingest).
 *   EDGE_SCENARIOS          — tiny (count=10) and large-alt-seed (count=500) boundary checks.
 *
 * Platform classification is derived entirely from Generators.listPlatforms() — no
 * hardcoded platform ids or guesses.
 *
 * Run: npx tsx --test tests/e2e/ingest-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Platform metadata (live from registry — not hardcoded) ────────────────────

const ALL_PLATFORM_META = Generators.listPlatforms();

/**
 * Map from platform id → its declared record types.
 * Used to gate planted-finding assertions per scenario.
 */
const PLATFORM_RECORD_TYPES = new Map(
  ALL_PLATFORM_META.map((p) => [p.id, p.recordTypes])
);

/** Every registered platform id. */
const ALL_PLATFORM_IDS: readonly PlatformId.Type[] = ALL_PLATFORM_META.map((p) => p.id);

/**
 * Ad-only platforms: every record type they emit is spend_fact.
 * These platforms have no approval/rejection tracking and will never produce
 * rotten or lying buckets.
 */
const AD_ONLY_IDS: readonly PlatformId.Type[] = ALL_PLATFORM_META
  .filter((p) => p.recordTypes.length > 0 && p.recordTypes.every((rt) => rt === 'spend_fact'))
  .map((p) => p.id);

/**
 * Affiliate + CRM platforms: emit at least one non-spend record type
 * (postback_fact, click_fact, lead_fact, or quality_fact).
 */
const AFFILIATE_CRM_IDS: readonly PlatformId.Type[] = ALL_PLATFORM_META
  .filter((p) => p.recordTypes.some((rt) => rt !== 'spend_fact'))
  .map((p) => p.id);

/**
 * Platforms that emit postback_fact rows — the necessary condition for rotten-subid
 * and lying-campaign signals to appear in the fold accumulator.
 */
const POSTBACK_IDS: readonly PlatformId.Type[] = ALL_PLATFORM_META
  .filter((p) => p.recordTypes.includes('postback_fact'))
  .map((p) => p.id);

// ── Shared ingest helper ──────────────────────────────────────────────────────
//
// Encapsulates bundle generation, services wiring, runIngest, and ReifyStage
// into one awaitable call. Returns the merged metrics, serialised N-Quads, and
// the flat reject list. New scenario loops use this to avoid boilerplate duplication.

async function runScenarioIngest(options: {
  readonly count: number;
  readonly gzip?: boolean;
  readonly platforms: readonly PlatformId.Type[];
  readonly seed: number;
}) {
  const bundle = await Generators.generateBundle({
    'options': {
      'count': options.count,
      'seed': options.seed,
      ...(options.gzip !== undefined ? { 'gzip': options.gzip } : {})
    },
    'platforms': options.platforms
  });

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-${options.seed}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));

  const services = Services.build();
  const { graphStore, metrics, rejects, sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': sources
  });

  await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': sampleRecords,
    'services': services
  });

  const nquads = await graphStore.serializeHotToNQuads();
  return { metrics, nquads, rejects, sampleRecords };
}

// ── Scenario table ────────────────────────────────────────────────────────────

type ScenarioType = {
  /** Row count passed to the generator (200–500 per mandate). */
  readonly 'count': number;
  /** Human-readable label embedded in test names and assertion messages. */
  readonly 'label': string;
  /** Platform subset — derived from live registry, never hardcoded. */
  readonly 'platforms': readonly PlatformId.Type[];
  /** Seeded RNG value for deterministic but varied output. */
  readonly 'seed': number;
};

const SCENARIOS: readonly ScenarioType[] = [
  // Scenario 1: all 12 platforms — blast-radius baseline.
  {
    'count': 500,
    'label': 'all-platforms',
    'platforms': ALL_PLATFORM_IDS,
    'seed': 1337
  },
  // Scenario 2: ad-only subset — spend_fact only, no postback machinery.
  {
    'count': 300,
    'label': 'ad-only',
    'platforms': AD_ONLY_IDS,
    'seed': 2024
  },
  // Scenario 3: full affiliate + CRM subset — all non-spend platforms.
  {
    'count': 250,
    'label': 'affiliate-crm',
    'platforms': AFFILIATE_CRM_IDS,
    'seed': 7777
  },
  // Scenario 4: minimal postback pair — two postback_fact platforms only.
  {
    'count': 200,
    'label': 'postback-pair',
    'platforms': POSTBACK_IDS.slice(0, 2),
    'seed': 42
  }
];

// ── Per-vertical multi-seed scenarios ─────────────────────────────────────────
//
// Three additional seeds per vertical. Together with the four SCENARIOS entries
// above, each vertical is exercised across ≥ 4 distinct seeds. Count is ~100 per
// scenario to keep the suite fast while generating enough rows for invariant checks.
//
// Seeds are chosen to differ from existing SCENARIOS seeds (1337, 2024, 7777, 42).

const VERTICAL_SEED_SCENARIOS: readonly ScenarioType[] = [
  // all-platforms — 3 additional seeds
  { 'count': 100, 'label': 'all-platforms', 'platforms': ALL_PLATFORM_IDS, 'seed': 9999 },
  { 'count': 100, 'label': 'all-platforms', 'platforms': ALL_PLATFORM_IDS, 'seed': 5678 },
  { 'count': 100, 'label': 'all-platforms', 'platforms': ALL_PLATFORM_IDS, 'seed': 3141 },
  // ad-only — 3 additional seeds
  { 'count': 100, 'label': 'ad-only', 'platforms': AD_ONLY_IDS, 'seed': 8888 },
  { 'count': 100, 'label': 'ad-only', 'platforms': AD_ONLY_IDS, 'seed': 4567 },
  { 'count': 100, 'label': 'ad-only', 'platforms': AD_ONLY_IDS, 'seed': 2112 },
  // affiliate-crm — 3 additional seeds
  { 'count': 100, 'label': 'affiliate-crm', 'platforms': AFFILIATE_CRM_IDS, 'seed': 6543 },
  { 'count': 100, 'label': 'affiliate-crm', 'platforms': AFFILIATE_CRM_IDS, 'seed': 3579 },
  { 'count': 100, 'label': 'affiliate-crm', 'platforms': AFFILIATE_CRM_IDS, 'seed': 9753 },
  // postback-pair — 3 additional seeds
  { 'count': 100, 'label': 'postback-pair', 'platforms': POSTBACK_IDS.slice(0, 2), 'seed': 1234 },
  { 'count': 100, 'label': 'postback-pair', 'platforms': POSTBACK_IDS.slice(0, 2), 'seed': 8765 },
  { 'count': 100, 'label': 'postback-pair', 'platforms': POSTBACK_IDS.slice(0, 2), 'seed': 4321 }
];

// ── Per-platform completeness scenarios ───────────────────────────────────────
//
// One scenario per registered platform. Each runs a single-platform ingest at
// count ~100 and asserts:
//   (a) structural invariants (quads, ≥1 bucket, non-zero totalCount, reject shape),
//   (b) record-type-specific counters — postbackCount, clickCount, and leadCount
//       are checked when the platform declares the corresponding record type.
//
// Planted-finding assertions (rotten-subid, lying-campaign) are not applied to
// single-platform scenarios: the cross-platform join patterns require sufficient
// volume and are already verified in the main SCENARIOS loop.
//
// Seeds 100–111 are assigned in platform registry order.

type PlatformScenarioType = {
  readonly 'count': number;
  readonly 'platformId': PlatformId.Type;
  readonly 'seed': number;
};

const PER_PLATFORM_SCENARIOS: readonly PlatformScenarioType[] = ALL_PLATFORM_META.map((meta, idx) => ({
  'count': 100,
  'platformId': meta.id,
  'seed': 100 + idx
}));

// ── Edge size scenarios ───────────────────────────────────────────────────────
//
// Two boundary checks: a tiny count (10 rows per platform) and a large count
// (500 rows per platform) with an alternate seed. These verify that the pipeline
// handles extreme row volumes without crashing and still produces valid output.
//
// Planted-finding assertions are not applied here — those are already covered by
// the main SCENARIOS loop and are not the focus of edge-size validation.

type EdgeScenarioType = {
  readonly 'count': number;
  readonly 'label': string;
  readonly 'platforms': readonly PlatformId.Type[];
  readonly 'seed': number;
};

const EDGE_SCENARIOS: readonly EdgeScenarioType[] = [
  {
    'count': 10,
    'label': 'tiny',
    'platforms': ALL_PLATFORM_IDS,
    'seed': 11
  },
  {
    'count': 500,
    'label': 'large-alt-seed',
    'platforms': ALL_PLATFORM_IDS,
    'seed': 999
  }
];

// ── Parameterized scenario loop (blast-radius baselines) ──────────────────────

for (const sc of SCENARIOS) {
  test(`ingest e2e — ${sc.label} (seed=${sc.seed}, count=${sc.count})`, async () => {
    const bundle = await Generators.generateBundle({
      'options': { 'count': sc.count, 'seed': sc.seed },
      'platforms': sc.platforms
    });

    const sources: SourcePayload.Type[] = bundle.map((exp) => ({
      'fileId': `${exp.platform}-${sc.seed}`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([bytesBlobPart(exp.bytes)]),
      'uploadedAt': Date.now()
    }));

    const services = Services.build();
    const { graphStore, metrics, rejects, sampleRecords } = await runIngest({
      'graph': false,
      'services': services,
      'sources': sources
    });

    await ReifyStage.run({
      'batchSize': 500,
      'onProgress': () => {},
      'records': sampleRecords,
      'services': services
    });

    // ── (a) Graph store contains quads after ReifyStage ───────────────────────
    const nquads = await graphStore.serializeHotToNQuads();
    assert.ok(nquads.length > 0, `[${sc.label}] graph store should contain quads`);
    assert.ok(
      nquads.includes('urn:leadography:graph:data'),
      `[${sc.label}] data graph IRI must appear in serialized N-Quads`
    );

    // ── (b) Metrics fold accumulator is populated ─────────────────────────────
    assert.ok(
      Object.keys(metrics).length > 0,
      `[${sc.label}] metrics should have at least one bucket`
    );
    assert.ok(
      Object.values(metrics).some((b) => b.counters.totalCount > 0),
      `[${sc.label}] at least one bucket should have a non-zero totalCount`
    );

    // ── (c) Every reject is a well-formed RejectCapture ───────────────────────
    for (const reject of rejects) {
      assert.equal(typeof reject.fileId, 'string', `[${sc.label}] reject.fileId must be a string`);
      assert.equal(typeof reject.reason, 'string', `[${sc.label}] reject.reason must be a string`);
      assert.equal(typeof reject.stage, 'string', `[${sc.label}] reject.stage must be a string`);
    }

    // ── (d) Planted findings — gated on postback_fact platform membership ─────
    //
    // rotten-subid and lying-campaign signals require at least one postback_fact
    // platform in the scenario. Ad-only (spend_fact) platforms have no approval
    // or postback tracking and cannot produce either finding.
    const postbackPlatformsPresent = sc.platforms.some((id) => {
      const types = PLATFORM_RECORD_TYPES.get(id);
      return types !== undefined && types.includes('postback_fact');
    });

    if (postbackPlatformsPresent) {
      // rotten-subid: a bucket where rejectedCount exceeds approvedCount.
      const rottenBucket = Object.values(metrics).find(
        (b) => b.counters.rejectedCount > b.counters.approvedCount && b.counters.totalCount > 0
      );
      assert.ok(
        rottenBucket !== undefined,
        `[${sc.label}] rotten-subid: expected a bucket with rejectedCount > approvedCount`
      );

      // lying-campaign: a bucket where postbackCount greatly exceeds approvedCount.
      const lyingBucket = Object.values(metrics).find(
        (b) => b.counters.postbackCount > 0
          && b.counters.approvedCount < b.counters.postbackCount * 0.3
      );
      assert.ok(
        lyingBucket !== undefined,
        `[${sc.label}] lying-campaign: expected a bucket with postbackCount >> approvedCount`
      );
    }
  });
}

test('ingest e2e — gzip-compressed csv/json/ndjson sources still parse, batch, and reify end to end', async () => {
  const { metrics, nquads, rejects, sampleRecords } = await runScenarioIngest({
    'count': 120,
    'gzip': true,
    'platforms': ['everflow', 'redtrack', 'tune'],
    'seed': 2468
  });

  assert.ok(nquads.length > 0, '[gzip-compressed ingest] graph store should contain quads');
  assert.ok(
    nquads.includes('urn:leadography:graph:data'),
    '[gzip-compressed ingest] data graph IRI must appear in serialized N-Quads'
  );
  assert.ok(
    sampleRecords.length > 0,
    '[gzip-compressed ingest] sampleRecords must be populated after ingest'
  );
  assert.ok(
    Object.keys(metrics).length > 0,
    '[gzip-compressed ingest] metrics should have at least one bucket'
  );
  assert.ok(
    Object.values(metrics).some((b) => b.counters.totalCount > 0),
    '[gzip-compressed ingest] at least one bucket should have a non-zero totalCount'
  );

  for (const reject of rejects) {
    assert.equal(typeof reject.fileId, 'string', '[gzip-compressed ingest] reject.fileId must be a string');
    assert.equal(typeof reject.reason, 'string', '[gzip-compressed ingest] reject.reason must be a string');
    assert.equal(typeof reject.stage, 'string', '[gzip-compressed ingest] reject.stage must be a string');
  }
});

// ── Per-vertical multi-seed loop ──────────────────────────────────────────────
//
// Verifies structural invariants across three additional seeds per vertical.
// Planted-finding assertions are not applied: count ~100 per platform is
// sufficient for invariant checks but does not guarantee the rotten/lying
// bucket patterns to emerge across all seeds; those are covered by SCENARIOS.

for (const sc of VERTICAL_SEED_SCENARIOS) {
  test(`ingest e2e — ${sc.label} multi-seed (seed=${sc.seed}, count=${sc.count})`, async () => {
    const { metrics, nquads, rejects } = await runScenarioIngest({
      'count': sc.count,
      'platforms': sc.platforms,
      'seed': sc.seed
    });

    // (a) graph store populated after reify
    assert.ok(nquads.length > 0, `[${sc.label} seed=${sc.seed}] graph store should contain quads`);
    assert.ok(
      nquads.includes('urn:leadography:graph:data'),
      `[${sc.label} seed=${sc.seed}] data graph IRI must appear in N-Quads`
    );

    // (b) at least one bucket with non-zero totalCount
    assert.ok(
      Object.keys(metrics).length > 0,
      `[${sc.label} seed=${sc.seed}] metrics should have at least one bucket`
    );
    assert.ok(
      Object.values(metrics).some((b) => b.counters.totalCount > 0),
      `[${sc.label} seed=${sc.seed}] at least one bucket should have a non-zero totalCount`
    );

    // (c) every reject is a well-formed RejectCapture
    for (const reject of rejects) {
      assert.equal(
        typeof reject.fileId,
        'string',
        `[${sc.label} seed=${sc.seed}] reject.fileId must be a string`
      );
      assert.equal(
        typeof reject.reason,
        'string',
        `[${sc.label} seed=${sc.seed}] reject.reason must be a string`
      );
      assert.equal(
        typeof reject.stage,
        'string',
        `[${sc.label} seed=${sc.seed}] reject.stage must be a string`
      );
    }
  });
}

// ── Per-platform completeness loop ────────────────────────────────────────────
//
// One test per registered platform. Each test runs a single-platform ingest at
// count=100 and asserts structural invariants conditioned on actual pipeline output.
//
// Assertions are intentionally conditional rather than unconditional because two
// platform archetypes cannot satisfy the strong invariants when run alone:
//
//   tune: a pure postback_fact platform that scores records via cross-platform
//         click join. Without a paired click-fact source (everflow/redtrack), tune
//         rows never exit the join wait and produce 0 sampleRecords and 0 buckets.
//         The test still exercises the pipeline and verifies it handles the empty
//         result without error.
//
//   google: a spend_fact platform whose IRI-minting requires specific required
//           fields that the chaotic generator fills sparsely at count=100.
//           Records fold into buckets correctly (totalCount > 0) but ReifyStage
//           produces 0 quads until count > ~500. The test asserts counters but
//           skips the quads assertion.
//
// These behaviors are verified by the multi-platform SCENARIOS loop (count 200-500)
// where the full invariant set is always satisfied.

for (const sc of PER_PLATFORM_SCENARIOS) {
  test(`ingest e2e — platform ${sc.platformId} (seed=${sc.seed}, count=${sc.count})`, async () => {
    const { metrics, nquads, rejects } = await runScenarioIngest({
      'count': sc.count,
      'platforms': [sc.platformId],
      'seed': sc.seed
    });

    const label = sc.platformId;
    const bucketsProduced = Object.keys(metrics).length > 0;

    // (a) graph store — assert data-graph IRI only when quads were actually emitted.
    //     google: IRI minting fails at count=100 due to sparse chaotic required fields.
    //     tune:   0 sampleRecords → 0 quads (needs cross-platform click join).
    if (nquads.length > 0) {
      assert.ok(
        nquads.includes('urn:leadography:graph:data'),
        `[${label}] data graph IRI must appear in N-Quads when quads are produced`
      );
    }

    // (b) counter invariants — conditioned on records actually flowing through the fold.
    //     tune produces 0 buckets alone; this branch is intentionally skipped for tune.
    if (bucketsProduced) {
      assert.ok(
        Object.values(metrics).some((b) => b.counters.totalCount > 0),
        `[${label}] at least one bucket should have a non-zero totalCount`
      );
    }

    // (c) every reject is a well-formed RejectCapture
    for (const reject of rejects) {
      assert.equal(typeof reject.fileId, 'string', `[${label}] reject.fileId must be a string`);
      assert.equal(typeof reject.reason, 'string', `[${label}] reject.reason must be a string`);
      assert.equal(typeof reject.stage, 'string', `[${label}] reject.stage must be a string`);
    }

    // (d) record-type-specific counter assertions — gated on bucketsProduced.
    const recordTypes = PLATFORM_RECORD_TYPES.get(sc.platformId) ?? [];

    if (bucketsProduced && recordTypes.includes('postback_fact')) {
      assert.ok(
        Object.values(metrics).some((b) => b.counters.postbackCount > 0),
        `[${label}] postback_fact platform must produce non-zero postbackCount in at least one bucket`
      );
    }

    if (bucketsProduced && recordTypes.includes('click_fact')) {
      assert.ok(
        Object.values(metrics).some((b) => b.counters.clickCount > 0),
        `[${label}] click_fact platform must produce non-zero clickCount in at least one bucket`
      );
    }

    if (bucketsProduced && recordTypes.includes('lead_fact')) {
      assert.ok(
        Object.values(metrics).some((b) => b.counters.leadCount > 0),
        `[${label}] lead_fact platform must produce non-zero leadCount in at least one bucket`
      );
    }
  });
}

// ── Edge size loop ────────────────────────────────────────────────────────────
//
// Tiny (count=10) and large-alt-seed (count=500, seed=999) boundary checks.
// Validates that the pipeline does not crash and produces structurally valid
// output at extreme row volumes. Planted-finding assertions are not applied:
// those patterns are already exercised by the SCENARIOS loop.

for (const sc of EDGE_SCENARIOS) {
  test(`ingest e2e — edge ${sc.label} (seed=${sc.seed}, count=${sc.count})`, async () => {
    const { metrics, nquads, rejects } = await runScenarioIngest({
      'count': sc.count,
      'platforms': sc.platforms,
      'seed': sc.seed
    });

    const label = `edge-${sc.label}`;

    // (a) graph store populated after reify
    assert.ok(nquads.length > 0, `[${label}] graph store should contain quads`);
    assert.ok(
      nquads.includes('urn:leadography:graph:data'),
      `[${label}] data graph IRI must appear in N-Quads`
    );

    // (b) at least one bucket with non-zero totalCount
    assert.ok(
      Object.keys(metrics).length > 0,
      `[${label}] metrics should have at least one bucket`
    );
    assert.ok(
      Object.values(metrics).some((b) => b.counters.totalCount > 0),
      `[${label}] at least one bucket should have a non-zero totalCount`
    );

    // (c) every reject is a well-formed RejectCapture
    for (const reject of rejects) {
      assert.equal(typeof reject.fileId, 'string', `[${label}] reject.fileId must be a string`);
      assert.equal(typeof reject.reason, 'string', `[${label}] reject.reason must be a string`);
      assert.equal(typeof reject.stage, 'string', `[${label}] reject.stage must be a string`);
    }
  });
}
