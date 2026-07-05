/**
 * insights.test.ts — parameterized behavioral tests for the Insights preset library.
 *
 * Runs a scenario table (seed × count × platform subset), ingests real vendor-
 * shaped data via the full pipeline, and asserts Insights invariants per scenario.
 * No mocks — all inputs come from the real generator and ingest pipeline.
 *
 * Platform verticals:
 *   all-platforms   — full 12-platform stack (4 seeds × varied counts)
 *   ad-only         — spend_fact only (Google, Meta, Taboola, Tiktok)
 *   affiliate       — postback_fact only (Cake, Everflow, Redtrack, Tune)
 *   CRM/ESP         — quality_fact + lead_fact (HighLevel, HubSpot, Klaviyo, Mailchimp)
 *   cross           — Meta + Redtrack + Tune (spend + postback; enables lying-campaigns gate)
 *
 * Planted-finding assertions are gated on platform membership so ad-only and
 * CRM/ESP subsets are exercised without false failures.
 *
 * Run: npx tsx --test tests/unit/insights.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { Options } from '../../src/generators/internal/Options.js';
import { Scenario } from '../../src/generators/scenario/Scenario.js';
import { Insights } from '../../src/insights/Insights.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';

// ── Platform subsets derived from real Generators.listPlatforms() ─────────────

const ALL_PLATFORMS: readonly PlatformId.Type[] = Generators.listPlatforms().map((p) => p.id);

/** spend_fact only — Google, Meta, Taboola, Tiktok */
const AD_PLATFORMS: readonly PlatformId.Type[] = Generators.listPlatforms()
  .filter((p) => p.recordTypes.includes('spend_fact'))
  .map((p) => p.id);

/** postback_fact (and click_fact) but NOT spend_fact — Cake, Everflow, Redtrack, Tune */
const POSTBACK_PLATFORMS: readonly PlatformId.Type[] = Generators.listPlatforms()
  .filter((p) => p.recordTypes.includes('postback_fact') && !p.recordTypes.includes('spend_fact'))
  .map((p) => p.id);

/** quality_fact / lead_fact only — HighLevel, HubSpot, Klaviyo, Mailchimp */
const CRM_ESP_PLATFORMS: readonly PlatformId.Type[] = Generators.listPlatforms()
  .filter(
    (p) =>
      !p.recordTypes.includes('spend_fact') &&
      !p.recordTypes.includes('postback_fact') &&
      (p.recordTypes.includes('quality_fact') || p.recordTypes.includes('lead_fact'))
  )
  .map((p) => p.id);

/** Meta + Redtrack + Tune — spend + postback cross-type enables lying-campaigns gate */
const MIXED_PLATFORMS: readonly PlatformId.Type[] = Generators.listPlatforms()
  .filter((p) => p.id === 'meta' || p.id === 'redtrack' || p.id === 'tune')
  .map((p) => p.id);

// ── Platform membership sets for per-invariant gating ────────────────────────

const POSTBACK_PLATFORM_IDS: ReadonlySet<PlatformId.Type> = new Set(
  Generators.listPlatforms()
    .filter((p) => p.recordTypes.includes('postback_fact'))
    .map((p) => p.id)
);

const QUALITY_PLATFORM_IDS: ReadonlySet<PlatformId.Type> = new Set(
  Generators.listPlatforms()
    .filter((p) => p.recordTypes.includes('quality_fact'))
    .map((p) => p.id)
);

const LEAD_PLATFORM_IDS: ReadonlySet<PlatformId.Type> = new Set(
  Generators.listPlatforms()
    .filter((p) => p.recordTypes.includes('lead_fact'))
    .map((p) => p.id)
);

const SPEND_PLATFORM_IDS: ReadonlySet<PlatformId.Type> = new Set(
  Generators.listPlatforms()
    .filter((p) => p.recordTypes.includes('spend_fact'))
    .map((p) => p.id)
);

// ── Scenario table ─────────────────────────────────────────────────────────────

type ScenarioEntry = {
  'count': number;
  'label': string;
  'platforms': readonly PlatformId.Type[];
  'seed': number;
};

const SCENARIOS: readonly ScenarioEntry[] = [
  // ── all-platforms: 4 distinct seeds × varied counts (includes small=50, large=500)
  {
    'count': 500,
    'label': 'all-platforms seed=1337 count=500',
    'platforms': ALL_PLATFORMS,
    'seed': 1337
  },
  {
    'count': 50,
    'label': 'all-platforms seed=42 count=50',
    'platforms': ALL_PLATFORMS,
    'seed': 42
  },
  {
    'count': 200,
    'label': 'all-platforms seed=777 count=200',
    'platforms': ALL_PLATFORMS,
    'seed': 777
  },
  {
    'count': 100,
    'label': 'all-platforms seed=9001 count=100',
    'platforms': ALL_PLATFORMS,
    'seed': 9001
  },

  // ── ad-only (spend_fact): 4 distinct seeds × varied counts
  {
    'count': 300,
    'label': 'ad-only seed=2024 count=300',
    'platforms': AD_PLATFORMS,
    'seed': 2024
  },
  {
    'count': 50,
    'label': 'ad-only seed=101 count=50',
    'platforms': AD_PLATFORMS,
    'seed': 101
  },
  {
    'count': 500,
    'label': 'ad-only seed=555 count=500',
    'platforms': AD_PLATFORMS,
    'seed': 555
  },
  {
    'count': 150,
    'label': 'ad-only seed=8888 count=150',
    'platforms': AD_PLATFORMS,
    'seed': 8888
  },

  // ── affiliate / postback-only: 4 distinct seeds × varied counts
  {
    'count': 200,
    'label': 'affiliate seed=999 count=200',
    'platforms': POSTBACK_PLATFORMS,
    'seed': 999
  },
  {
    'count': 50,
    'label': 'affiliate seed=200 count=50',
    'platforms': POSTBACK_PLATFORMS,
    'seed': 200
  },
  {
    'count': 500,
    'label': 'affiliate seed=3333 count=500',
    'platforms': POSTBACK_PLATFORMS,
    'seed': 3333
  },
  {
    'count': 75,
    'label': 'affiliate seed=6666 count=75',
    'platforms': POSTBACK_PLATFORMS,
    'seed': 6666
  },

  // ── CRM/ESP (quality_fact + lead_fact): 4 distinct seeds × varied counts
  {
    'count': 100,
    'label': 'crm-esp seed=4321 count=100',
    'platforms': CRM_ESP_PLATFORMS,
    'seed': 4321
  },
  {
    'count': 50,
    'label': 'crm-esp seed=7777 count=50',
    'platforms': CRM_ESP_PLATFORMS,
    'seed': 7777
  },
  {
    'count': 500,
    'label': 'crm-esp seed=1111 count=500',
    'platforms': CRM_ESP_PLATFORMS,
    'seed': 1111
  },
  {
    'count': 200,
    'label': 'crm-esp seed=2222 count=200',
    'platforms': CRM_ESP_PLATFORMS,
    'seed': 2222
  },

  // ── cross / mixed (Meta + Redtrack + Tune): 2 seeds × varied counts
  // spend_fact (Meta) + postback_fact (Redtrack, Tune) → lying-campaigns gate fires
  {
    'count': 400,
    'label': 'cross seed=5678 count=400',
    'platforms': MIXED_PLATFORMS,
    'seed': 5678
  },
  {
    'count': 50,
    'label': 'cross seed=7890 count=50',
    'platforms': MIXED_PLATFORMS,
    'seed': 7890
  }
];

// ── Helpers ────────────────────────────────────────────────────────────────────

type InsightRow = Record<string, null | number | string>;
type InsightResult = { 'columns': readonly string[]; 'rows': readonly InsightRow[] };

async function buildGraphStore(sc: ScenarioEntry): Promise<{
  'graphStore': Awaited<ReturnType<typeof runIngest>>['graphStore'];
  'scenario': Scenario.DataType;
}> {
  const scenario = Scenario.create({
    'options': Options.resolve({ 'options': { 'count': sc.count, 'seed': sc.seed } })
  });

  const bundle = await Generators.generateBundle({
    'options': { 'count': sc.count, 'seed': sc.seed },
    'platforms': sc.platforms
  });

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-${String(sc.seed)}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));

  const services = Services.build();
  const { graphStore, sampleRecords } = await runIngest({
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

  return { 'graphStore': graphStore, 'scenario': scenario };
}

// ── Parameterized scenario loop ────────────────────────────────────────────────

for (const sc of SCENARIOS) {
  test(`insights: ${sc.label}`, async () => {

    const { graphStore, scenario } = await buildGraphStore(sc);
    const rottenSubid = scenario.rottenPublisherSubid;
    const lyingCampaignId = scenario.lyingCampaignId;

    // ── Invariant 1: Insights.list returns all presets with required fields ────

    const presets = Insights.list();
    assert.ok(presets.length >= 1, `${sc.label}: Insights.list must return at least one preset`);
    for (const preset of presets) {
      assert.ok(
        typeof preset.id === 'string' && preset.id.length > 0,
        `${sc.label}: preset.id must be non-empty`
      );
      assert.ok(
        typeof preset.label === 'string' && preset.label.length > 0,
        `${sc.label}: preset.label must be non-empty`
      );
      assert.ok(
        typeof preset.description === 'string' && preset.description.length > 0,
        `${sc.label}: preset.description must be non-empty`
      );
      assert.ok(
        Array.isArray(preset.columns) && preset.columns.length > 0,
        `${sc.label}: preset.columns must be non-empty`
      );
      assert.ok(
        typeof preset.sparql === 'string' && preset.sparql.length > 0,
        `${sc.label}: preset.sparql must be non-empty`
      );
      assert.ok(
        Array.isArray(preset.params),
        `${sc.label}: preset.params must be an array`
      );
    }

    // ── Invariant 2: unknown preset throws ────────────────────────────────────

    await assert.rejects(
      Insights.run({ 'graphStore': graphStore, 'preset': 'unknown-preset' }),
      /unknown preset/
    );

    // ── Invariant 3: run every preset — cache results for downstream assertions

    const presetResults = new Map<string, InsightResult>();
    for (const preset of presets) {
      const result = await Insights.run({ 'graphStore': graphStore, 'preset': preset.id });
      presetResults.set(preset.id, result);
    }

    // ── Invariant 4: columns shape + numeric values non-negative ──────────────

    for (const preset of presets) {
      const result = presetResults.get(preset.id);
      assert.ok(result !== undefined, `${sc.label} ${preset.id}: result must be cached`);

      assert.ok(
        result.columns.length > 0,
        `${sc.label} ${preset.id}: columns must be non-empty`
      );
      assert.deepEqual(
        [...result.columns],
        preset.columns,
        `${sc.label} ${preset.id}: returned columns must match preset declaration`
      );
      assert.ok(
        Array.isArray(result.rows),
        `${sc.label} ${preset.id}: rows must be an array`
      );

      // All numeric binding values must be >= 0 (counts, sums are non-negative).
      for (const row of result.rows) {
        for (const col of result.columns) {
          const val: InsightRow[string] = row[col];
          if (typeof val === 'number') {
            assert.ok(
              val >= 0,
              `${sc.label} ${preset.id}.${col}: numeric value must be >= 0 (got ${String(val)})`
            );
          }
        }
      }
    }

    // ── Invariant 5: data-presence gating — presets return rows when data exists

    const hasPostback = sc.platforms.some((id) => POSTBACK_PLATFORM_IDS.has(id));
    const hasQuality = sc.platforms.some((id) => QUALITY_PLATFORM_IDS.has(id));
    const hasLead = sc.platforms.some((id) => LEAD_PLATFORM_IDS.has(id));
    const hasSpend = sc.platforms.some((id) => SPEND_PLATFORM_IDS.has(id));
    const hasMeta = sc.platforms.includes('meta');

    // approval-by-platform: postback records exist → at least one platform row.
    if (hasPostback) {
      const r = presetResults.get('approval-by-platform');
      assert.ok(r !== undefined, `${sc.label}: approval-by-platform result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: approval-by-platform must return rows when postback platforms present`
      );
    }

    // ── Computed gate conditions derived from actual graph data ──────────────
    // approval-by-platform is always run in the preset loop and reflects what
    // the ingest pipeline actually stored — not a raw sc.count proxy.

    const approvalData = presetResults.get('approval-by-platform');
    assert.ok(approvalData !== undefined, `${sc.label}: approval-by-platform must be cached`);

    // Total postback_fact records in the graph across all platforms.
    // Used to gate presets that require a minimum volume of postback data.
    // With ~25 % rotten-subid rate and minVolume=5 default, 20 total postbacks
    // guarantee ≥5 rotten-subid rows so rotten-publishers and poison-vs-scale
    // can return rows regardless of how the count budget is split between
    // click_fact and postback_fact rows by any given generator.
    const totalPostbacksInGraph = approvalData.rows.reduce(
      (sum, row) => sum + Number(row['total'] ?? 0), 0
    );

    // Whether any platform has approved postbacks in the graph.
    // geo-daypart-pockets filters on status="approved" AND country AND revenue;
    // hasApprovedPostbacksInGraph is a necessary precondition for it to return rows.
    // Adapters emit approvedAt as an ISO-8601 string, which satisfies the entity
    // schema (anyOf: [string, null]) so toQuads succeeds and ReifyStage retains
    // approved postback records — this flag is true for affiliate scenarios with
    // sufficient volume.
    const hasApprovedPostbacksInGraph = approvalData.rows.some(
      (row) => Number(row['approved'] ?? 0) > 0
    );

    // rotten-publishers: planted subid guarantees rows when total postback volume
    // in the graph clears the HAVING threshold. Gate replaces the fragile sc.count
    // proxy with actual ingested data — totalPostbacksInGraph >= 20 ensures the
    // rotten subid (25 % of all clicks, always rejected) accumulates ≥ minVolume(5).
    if (hasPostback && totalPostbacksInGraph >= 20) {
      const r = presetResults.get('rotten-publishers');
      assert.ok(r !== undefined, `${sc.label}: rotten-publishers result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: rotten-publishers must return rows when totalPostbacksInGraph=${String(totalPostbacksInGraph)}`
      );
    }

    // geo-daypart-pockets: requires approved postbacks with country AND revenue in the
    // graph. Gate is derived from approval-by-platform: ≥1 approved postback in graph
    // is a necessary condition for the SPARQL status="approved" filter to match.
    if (hasPostback && hasApprovedPostbacksInGraph) {
      const r = presetResults.get('geo-daypart-pockets');
      assert.ok(r !== undefined, `${sc.label}: geo-daypart-pockets result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: geo-daypart-pockets must return rows when approved postbacks are in graph`
      );
    }

    // poison-vs-scale: aggregates postbacks by campaignId (approved, rejected, total).
    // Same volume dependency as rotten-publishers — any postback with a campaignId
    // in the graph is sufficient; use the same totalPostbacksInGraph >= 20 threshold.
    if (hasPostback && totalPostbacksInGraph >= 20) {
      const r = presetResults.get('poison-vs-scale');
      assert.ok(r !== undefined, `${sc.label}: poison-vs-scale result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: poison-vs-scale must return rows when totalPostbacksInGraph=${String(totalPostbacksInGraph)}`
      );
    }

    // complaint-hotspots: quality records exist → rows (grouped by country).
    if (hasQuality) {
      const r = presetResults.get('complaint-hotspots');
      assert.ok(r !== undefined, `${sc.label}: complaint-hotspots result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: complaint-hotspots must return rows when quality platforms present`
      );
    }

    // lead-quality-by-campaign: lead records exist → rows (grouped by platform).
    if (hasLead) {
      const r = presetResults.get('lead-quality-by-campaign');
      assert.ok(r !== undefined, `${sc.label}: lead-quality-by-campaign result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: lead-quality-by-campaign must return rows when lead platforms present`
      );
    }

    // spend-without-postback: spend records exist → at least one campaign spend row.
    if (hasSpend) {
      const r = presetResults.get('spend-without-postback');
      assert.ok(r !== undefined, `${sc.label}: spend-without-postback result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: spend-without-postback must return rows when spend platforms present`
      );
    }

    // cross-surface-activity: any funnel data (click/lead/postback) → rows.
    const hasFunnelData = hasPostback || hasLead;
    if (hasFunnelData) {
      const r = presetResults.get('cross-surface-activity');
      assert.ok(r !== undefined, `${sc.label}: cross-surface-activity result must be defined`);
      assert.ok(
        r.rows.length > 0,
        `${sc.label}: cross-surface-activity must return rows when funnel platforms present`
      );
    }

    // ── Invariant 6: cross-preset consistency ─────────────────────────────────
    // Platforms appearing in approval-by-platform (postback aggregates) must also
    // appear in cross-surface-activity postback rows — both query the same triple store.

    if (hasPostback) {
      const approvalResult = presetResults.get('approval-by-platform');
      const crossResult = presetResults.get('cross-surface-activity');
      assert.ok(approvalResult !== undefined && crossResult !== undefined);

      const crossPostbackPlatforms = new Set(
        crossResult.rows
          .filter((row) => row['surface'] === 'postback')
          .map((row) => String(row['platform']))
      );

      for (const row of approvalResult.rows) {
        const plat = String(row['platform']);
        assert.ok(
          crossPostbackPlatforms.has(plat),
          `${sc.label}: platform "${plat}" in approval-by-platform must appear in cross-surface-activity postback rows`
        );
      }
    }

    // ── Invariant 7: planted findings (gated on platform membership) ──────────

    if (hasPostback) {
      // rotten-publishers: planted sub-ID surfaces with rejection rate > 50%.
      const rottenResult = presetResults.get('rotten-publishers');
      assert.ok(rottenResult !== undefined, `${sc.label}: rotten-publishers result must be defined`);

      if (rottenResult.rows.length > 0) {
        const rottenRow = rottenResult.rows.find((row) => String(row['subid']) === rottenSubid);
        assert.ok(
          rottenRow !== undefined,
          `${sc.label}: rotten-publishers must surface subid="${rottenSubid}" (got ${String(rottenResult.rows.length)} rows)`
        );

        const rejected = Number(rottenRow['rejected']);
        const total = Number(rottenRow['total']);

        assert.ok(rejected > 0, `${sc.label}: rotten publisher rejected must be > 0 (got ${String(rejected)})`);
        assert.ok(total > 0, `${sc.label}: rotten publisher total must be > 0 (got ${String(total)})`);
        assert.ok(
          rejected / total > 0.5,
          `${sc.label}: rotten publisher rejection rate must be > 50% (got ${String(rejected / total)})`
        );
      }
    }

    if (hasMeta && hasPostback) {
      // lying-campaigns: planted campaign surfaces with reported > approved postbacks.
      const lyingResult = presetResults.get('lying-campaigns');
      assert.ok(lyingResult !== undefined, `${sc.label}: lying-campaigns result must be defined`);

      const lyingRow = lyingResult.rows.find((row) => String(row['campaignId']) === lyingCampaignId);
      assert.ok(
        lyingRow !== undefined,
        `${sc.label}: lying-campaigns must surface campaignId="${lyingCampaignId}" (got ${String(lyingResult.rows.length)} rows)`
      );

      const reported = Number(lyingRow['totalReported']);
      const approved = Number(lyingRow['approvedPostbacks']);
      assert.ok(
        reported > approved,
        `${sc.label}: lying campaign reported (${String(reported)}) must exceed approved (${String(approved)})`
      );
    }
  });
}

// ── Standalone: minVolume param override for rotten-publishers ─────────────────
// Exercises the preset's only non-empty params entry. minVolume controls the
// HAVING threshold in the SPARQL subquery; higher thresholds yield fewer rows.

test('insights: rotten-publishers minVolume param overrides default', async () => {
  const sc: ScenarioEntry = {
    'count': 300,
    'label': 'param-override seed=1337 count=300',
    'platforms': POSTBACK_PLATFORMS,
    'seed': 1337
  };

  const { graphStore } = await buildGraphStore(sc);

  const withMin1 = await Insights.run({
    'graphStore': graphStore,
    'params': { 'minVolume': 1 },
    'preset': 'rotten-publishers'
  });
  const withMin50 = await Insights.run({
    'graphStore': graphStore,
    'params': { 'minVolume': 50 },
    'preset': 'rotten-publishers'
  });
  const withMin10000 = await Insights.run({
    'graphStore': graphStore,
    'params': { 'minVolume': 10000 },
    'preset': 'rotten-publishers'
  });

  // Tighter threshold → fewer or equal rows.
  assert.ok(
    withMin1.rows.length >= withMin50.rows.length,
    `minVolume=1 must return >= rows as minVolume=50 (got ${String(withMin1.rows.length)} vs ${String(withMin50.rows.length)})`
  );
  assert.ok(
    withMin50.rows.length >= withMin10000.rows.length,
    `minVolume=50 must return >= rows as minVolume=10000 (got ${String(withMin50.rows.length)} vs ${String(withMin10000.rows.length)})`
  );

  // 300 total records across 4 platforms — no subid can accumulate 10000 records.
  assert.strictEqual(
    withMin10000.rows.length,
    0,
    'minVolume=10000 must return 0 rows when total records is only 300'
  );

  // Columns are stable regardless of param value.
  assert.deepEqual(
    [...withMin1.columns],
    [...withMin10000.columns],
    'columns must be identical across different minVolume values'
  );
});
