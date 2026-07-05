/**
 * good-sample-planted-findings.test.ts — F-LIVE-2 regression: GOOD_SAMPLE must
 * surface all three planted findings through the real generation path.
 *
 * Mirrors AppRuntime's 'generateAndIngest' effect (Generators.plan +
 * Generators.generateExport per selection, weighted by weightPct) rather than
 * insights.test.ts's buildGraphStore helper — buildGraphStore's
 * Generators.generateBundle gives every platform the full count and ignores
 * weightPct, so it cannot reproduce GOOD_SAMPLE's actual selections/emptyRate/
 * blankFillRate/geoClusterProb config. No mocks — real generator, real
 * runIngest + ReifyStage, real Insights.run against the graph store.
 *
 * Run: npx tsx --test tests/unit/good-sample-planted-findings.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { Options } from '../../src/generators/internal/Options.js';
import { Scenario } from '../../src/generators/scenario/Scenario.js';
import { Insights } from '../../src/insights/Insights.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { GenConfigEntity } from '../../src/schemas/config/GenConfigEntity.js';

test('good-sample: surfaces all three planted findings through the real generation path', async () => {
  const gc = GenConfigEntity.GOOD_SAMPLE;

  const scenario = Scenario.create({
    'options': Options.resolve({ 'options': { 'count': gc.count, 'seed': gc.seed } })
  });

  const plan = Generators.plan({ 'selections': gc.selections, 'totalCount': gc.count });
  const exports_ = await Promise.all(plan.map((item) => {
    return Generators.generateExport({
      'options': {
        'anchorJitterDeg': gc.anchorJitterDeg,
        'approvalRateTierA': gc.approvalRateTierA,
        'approvalRateTierB': gc.approvalRateTierB,
        ...(gc.blankFillRate !== null ? { 'blankFillRate': gc.blankFillRate } : {}),
        'count': item.count,
        'emptyRateMax': gc.emptyRateMax,
        'emptyRateMin': gc.emptyRateMin,
        'format': item.format,
        'geoClusterProb': gc.geoClusterProb,
        'geoTierBias': gc.geoTierBias,
        'gzip': gc.gzip,
        'payoutMax': gc.payoutMax,
        'payoutMin': gc.payoutMin,
        'platform': item.platform,
        'revenueMax': gc.revenueMax,
        'revenueMin': gc.revenueMin,
        'seed': gc.seed,
        ...(gc.targetCountries.length === 1 ? { 'targetCountry': gc.targetCountries[0] } : {})
      }
    });
  }));

  const sources: SourcePayload.Type[] = exports_.map((exp) => ({
    'fileId': `${exp.platform}-good-sample`,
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

  // ── Finding 3: "platform metrics lie" campaign ──────────────────────────
  // GOOD_SAMPLE selects only everflow + google, so the google candidate in
  // scenario.lyingCampaignIds is the one whose evidence must survive.

  const lyingResult = await Insights.run({ 'graphStore': graphStore, 'preset': 'lying-campaigns' });
  assert.ok(
    lyingResult.rows.length >= 1,
    `lying-campaigns must return >= 1 row on GOOD_SAMPLE (got ${String(lyingResult.rows.length)})`
  );

  const lyingRow = lyingResult.rows.find((row) => scenario.lyingCampaignIds.includes(String(row['campaignId'])));
  assert.ok(
    lyingRow !== undefined,
    `lying-campaigns must surface one of [${scenario.lyingCampaignIds.join(', ')}] (got rows: ${JSON.stringify(lyingResult.rows)})`
  );

  const reported = Number(lyingRow?.['totalReported']);
  const approved = Number(lyingRow?.['approvedPostbacks']);
  assert.ok(
    reported > approved,
    `lying campaign reported (${String(reported)}) must exceed approved (${String(approved)})`
  );

  // ── Finding 1: rotten publisher sub-ID ───────────────────────────────────

  const rottenResult = await Insights.run({ 'graphStore': graphStore, 'preset': 'rotten-publishers' });
  assert.ok(
    rottenResult.rows.length >= 1,
    `rotten-publishers must return >= 1 row on GOOD_SAMPLE (got ${String(rottenResult.rows.length)})`
  );

  const rottenRow = rottenResult.rows.find((row) => String(row['subid']) === scenario.rottenPublisherSubid);
  assert.ok(
    rottenRow !== undefined,
    `rotten-publishers must surface subid="${scenario.rottenPublisherSubid}" (got rows: ${JSON.stringify(rottenResult.rows)})`
  );

  // ── Finding 2: Phoenix geo × evening-daypart pocket ──────────────────────

  const geoDaypartResult = await Insights.run({ 'graphStore': graphStore, 'preset': 'geo-daypart-pockets' });
  assert.ok(
    geoDaypartResult.rows.length >= 1,
    `geo-daypart-pockets must return >= 1 row on GOOD_SAMPLE (got ${String(geoDaypartResult.rows.length)})`
  );
});
