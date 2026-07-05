import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runIngest } from '../../src/orchestration/runIngest.js';

test('unknown-vendor rows route to reject-terminal — no metrics buckets created', async () => {
  const csvContent = [
    'widget_id,foo_metric,baz_count,qux_label,zorp_value',
    '001,42,7,alpha,0.5',
    '002,13,3,beta,1.2',
    '003,99,0,gamma,0.0'
  ].join('\n');

  const source: SourcePayload.Type = {
    'fileId': 'unknown-vendor-test',
    'fileName': 'unknown_vendor.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csvContent.length,
    'source': new Blob([csvContent], { 'type': 'text/csv' }),
    'uploadedAt': Date.now()
  };

  const { metrics, rejects } = await runIngest({ 'sources': [source] });

  assert.equal(Object.keys(metrics).length, 0, 'unknown-vendor file must produce zero metric buckets');
  assert.equal(rejects.length, 0, 'valid CSV with unknown vendor should have no parse-level rejects');
});
