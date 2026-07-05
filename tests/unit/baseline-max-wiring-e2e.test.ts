/**
 * baseline-max-wiring-e2e.test.ts — F-X-30 (wiring half): the "Baseline
 * history size" UI slider (`sourceEval.baselineMax`) must have a real,
 * observable effect through the actual live ingest path — `runIngest` →
 * `IngestDag.build` → `SegmentFoldGather` — not just when the strategy is
 * driven directly (that's `segment-fold-series-cap.test.ts`'s job).
 *
 * Run: npx tsx --test tests/unit/baseline-max-wiring-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

async function ingestWithBaselineMax(baselineMax: number): Promise<GeoSegmentMetrics.FoldAccumulatorType> {
  const bundle = await Generators.generateBundle({
    'options': { 'count': 600, 'seed': 424242 },
    'platforms': ['everflow']
  });
  const exp = bundle[0];
  assert.ok(exp !== undefined, 'bundle must produce at least one file');

  const source: SourcePayload.Type = {
    'fileId': `baseline-max-test-${String(baselineMax)}`,
    'fileName': exp.filename,
    'formatHint': null,
    'mimeType': exp.mimeType,
    'sizeBytes': exp.bytes.length,
    'source': new Blob([bytesBlobPart(exp.bytes)], { 'type': exp.mimeType }),
    'uploadedAt': Date.now()
  };

  const { metrics } = await runIngest({
    'graph': false,
    'services': Services.build(),
    'sourceEval': { ...ConfigEntity.CONFIG_DEFAULTS.sourceEval, 'baselineMax': baselineMax },
    'sources': [source]
  });
  return metrics;
}

test('runIngest threads sourceEval.baselineMax live into the fold — the UI slider has real effect end-to-end', async () => {
  const small = await ingestWithBaselineMax(3);
  const large = await ingestWithBaselineMax(50);

  const maxSeriesLength = (fold: GeoSegmentMetrics.FoldAccumulatorType): number => {
    return Object.values(fold).reduce((max, bucket) => { return Math.max(max, bucket.clickSeries.length); }, 0);
  };

  const smallMax = maxSeriesLength(small);
  const largeMax = maxSeriesLength(large);

  assert.ok(smallMax > 0, 'the ingest must produce at least one bucket with click activity to make this test meaningful');
  assert.ok(smallMax <= 3, `no bucket's clickSeries may exceed the configured baselineMax=3 (got ${String(smallMax)})`);
  assert.ok(
    largeMax > smallMax,
    `a larger configured baselineMax (50) must allow an observably longer clickSeries than baselineMax=3 (got ${String(largeMax)} vs ${String(smallMax)})`
  );
});
