import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bytesBlobPart } from '../support/bytesBlobPart.js';

import { CountryCentroid } from '../../src/geo/CountryCentroid.js';
import { Generators } from '../../src/generators/index.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

test('evidence pocket coords — CountryCentroid resolves non-zero WGS-84 for US pockets', async () => {
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-coord-test`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));

  const { metrics } = await runIngest({ 'sources': sources });
  const usBuckets = Object.values(metrics).filter((bucket) => bucket.dimensionKey.country === 'US');
  assert.ok(usBuckets.length > 0, 'should have at least one US-country bucket after full-bundle ingest');

  for (const bucket of usBuckets) {
    const coord = CountryCentroid.lookup({ 'country': bucket.dimensionKey.country });
    assert.notEqual(coord, null, 'CountryCentroid.lookup must resolve for "US"');
    if (coord !== null) {
      assert.notEqual(coord.lat, 0, 'US centroid lat must not be 0');
      assert.notEqual(coord.lng, 0, 'US centroid lng must not be 0');
    }
  }
});
