/**
 * cross-upload-attribution-e2e.test.ts — F-LIVE-1 regression test.
 *
 * The browser sends one upload message per platform file; each upload's own
 * `runIngest()` call only ever sees that one file, so cross-platform spend
 * attribution (an ad-spend file's campaignId joined to an affiliate-click
 * file's click distribution for the same campaignId) can only resolve once
 * a persistent, cross-upload campaign accumulator has both sides. Before this
 * fix, `worker.ts` never rebuilt that accumulator or re-derived bucket
 * metrics after a fold merge, so the live tier mix silently diverged from
 * what the exact same data produces through one `runIngest()` call — the
 * demo's tier distribution collapsed toward uncertain/poison.
 *
 * This test generates one bundle (Everflow click_fact + Meta spend_fact,
 * sharing campaignIds by construction) and ingests it two ways:
 *   (a) one `runIngest()` call over both files at once (the test/headless
 *       path every other e2e test already exercises)
 *   (b) the real worker, one upload message per file, sent sequentially
 *       (the real browser path)
 * and asserts the final per-tier pocket count is identical between the two.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';

import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { Generators } from '../../src/generators/index.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { BucketScore } from '../../src/scoring/BucketScore.js';
import { Services } from '../../src/orchestration/Services.js';
import { SpendAttribution } from '../../src/scoring/SpendAttribution.js';
import {
  buildInProcessTransport,
  sendClear
} from '../support/inProcessWorker.js';

// ── Shared fixture ────────────────────────────────────────────────────────────

const SEED = 424242;
const COUNT = 300;
// Everflow: click_fact (+ postback_fact) with real geo. Meta: spend_fact,
// campaign/day-level. Both generators receive the same seed, so campaignIds
// line up across the two platforms — the minimal pair attribution needs.
const PLATFORMS = ['everflow', 'meta'] as const;

let bundle: readonly Awaited<ReturnType<typeof Generators.generateBundle>>[number][];

before(async () => {
  bundle = await Generators.generateBundle({
    'options': { 'count': COUNT, 'seed': SEED },
    'platforms': [...PLATFORMS]
  });
});

// ── Helpers ────────────────────────────────────────────────────────────────────

function sourcesFromBundle(prefix: string): SourcePayload.Type[] {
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

/** Tier histogram from a single runIngest() call's merged metrics. */
async function singleCallHistogram(): Promise<Record<string, number>> {
  const { metrics } = await runIngest({
    'graph': false,
    'services': Services.build(),
    'sources': sourcesFromBundle('single')
  });
  const cfg = {
    'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
    'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
    'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
  };
  const hist: Record<string, number> = {};
  for (const bucket of Object.values(metrics)) {
    const derived = BucketScore.derive(bucket, cfg);
    const tier = derived.tier ?? 'uncertain';
    hist[tier] = (hist[tier] ?? 0) + 1;
  }
  return hist;
}

/**
 * Tier histogram from sending each platform file as a separate upload
 * message through the real worker, sequentially — the real browser path.
 */
async function multiUploadHistogram(
  transport: WorkerTransportInterface
): Promise<Record<string, number>> {
  const pocketTiers = new Map<string, string>();
  const unsubscribe = transport.onMessage((msg) => {
    if (msg.type === 'aggregate:delta') {
      for (const pocket of msg.pockets) {
        pocketTiers.set(pocket.pocketId, pocket.tier);
      }
    }
  });

  try {
    for (const exp of bundle) {
      const uploadId = `multi-${exp.platform}`;
      const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          innerUnsubscribe();
          reject(new Error(`multiUploadHistogram: embed:complete timed out for platform=${exp.platform}`));
        }, 120_000);

        const innerUnsubscribe = transport.onMessage((inner) => {
          if (
            inner.type === 'source:detected' &&
            inner.uploadId === uploadId &&
            !inner.autoProceeded
          ) {
            transport.send({ 'model': inner.detectedModel, 'type': 'confirm-source', 'uploadId': uploadId });
          }
          if (inner.type === 'embed:complete') {
            clearTimeout(timer);
            innerUnsubscribe();
            resolve();
          }
        });

        transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
      });
    }
  } finally {
    unsubscribe();
  }

  const hist: Record<string, number> = {};
  for (const tier of pocketTiers.values()) {
    hist[tier] = (hist[tier] ?? 0) + 1;
  }
  return hist;
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('cross-upload spend attribution (F-LIVE-1)', () => {
  let transport: WorkerTransportInterface;

  before(async () => {
    transport = await buildInProcessTransport();
    await sendClear(transport);
  });

  after(async () => {
    await sendClear(transport);
  });

  it('sequential per-platform uploads produce the same tier histogram as one runIngest() call', async () => {
    const expected = await singleCallHistogram();
    const actual = await multiUploadHistogram(transport);

    assert.ok(
      Object.values(expected).some((n) => n > 0),
      'sanity: single-call histogram must be non-empty'
    );
    assert.deepStrictEqual(
      actual,
      expected,
      `multi-upload tier histogram ${JSON.stringify(actual)} must equal single-call histogram ${JSON.stringify(expected)}`
    );
  });
});

describe('SpendAttribution.mergeAccumulators + attribute (idempotency)', () => {
  it('merging and attributing twice against unchanged accumulators produces byte-identical results', () => {
    const accA: GeoSegmentMetrics.CampaignAccumulatorsType = {
      'campaignCellClicks': { 'bucket-1': { 'camp-1': 40 }, 'bucket-2': { 'camp-1': 60 } },
      'campaignSpend': {}
    };
    const accB: GeoSegmentMetrics.CampaignAccumulatorsType = {
      'campaignCellClicks': {},
      'campaignSpend': { 'camp-1': 1000 }
    };

    const merged: GeoSegmentMetrics.CampaignAccumulatorsType = {
      'campaignCellClicks': {},
      'campaignSpend': {}
    };
    SpendAttribution.mergeAccumulators(merged, accA);
    SpendAttribution.mergeAccumulators(merged, accB);

    const firstPass = {
      'bucket-1': SpendAttribution.attribute(merged, 'bucket-1'),
      'bucket-2': SpendAttribution.attribute(merged, 'bucket-2')
    };
    const secondPass = {
      'bucket-1': SpendAttribution.attribute(merged, 'bucket-1'),
      'bucket-2': SpendAttribution.attribute(merged, 'bucket-2')
    };

    assert.deepStrictEqual(secondPass, firstPass, 'attribute() must be idempotent given unchanged accumulators');
    assert.ok(firstPass['bucket-1'] > 0, 'sanity: bucket-1 must receive nonzero attributed spend');
    assert.strictEqual(
      firstPass['bucket-1'] + firstPass['bucket-2'],
      1000,
      'attributed spend across all cells for a campaign must sum to its total spend'
    );

    // Re-merging the SAME source accumulators a second time must not double-count —
    // mergeAccumulators is additive by design, so calling it again on the same
    // `merged` target WOULD double the totals; this asserts that expectation
    // explicitly so a future caller does not accidentally call merge twice for
    // the same upload.
    const doubleMerged: GeoSegmentMetrics.CampaignAccumulatorsType = {
      'campaignCellClicks': {},
      'campaignSpend': {}
    };
    SpendAttribution.mergeAccumulators(doubleMerged, accA);
    SpendAttribution.mergeAccumulators(doubleMerged, accA);
    assert.strictEqual(
      doubleMerged.campaignCellClicks['bucket-1']?.['camp-1'],
      80,
      'mergeAccumulators is additive — merging the same source twice doubles it (caller must merge each upload exactly once)'
    );
  });
});
