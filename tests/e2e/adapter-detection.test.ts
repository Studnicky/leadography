import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AdapterRegistry } from '../../src/adapters/AdapterRegistry.js';
import { SampleDetect } from '../../src/orchestration/sampleDetect.js';

const META_REQUIRED = {
  'Amount spent (USD)': '12.34',
  'Link clicks': '5',
  'Result indicator': 'purchase'
};

const GOOGLE_REQUIRED = {
  'Avg. CPC': '0.42',
  'Conv. value': '31.00',
  'Impr.': '100'
};

test('AdapterRegistry.classify uses known shape dispatch and preserves ambiguity', () => {
  const meta = AdapterRegistry.classify({ 'record': META_REQUIRED });
  assert.equal(meta.model, 'meta');
  assert.equal(meta.passCount, 1);
  assert.deepEqual(meta.matchedIds, ['meta']);

  const metaWithNoise = AdapterRegistry.classify({
    'record': {
      ...META_REQUIRED,
      'irrelevant_column': 'noise'
    }
  });
  assert.equal(metaWithNoise.model, 'meta');
  assert.equal(metaWithNoise.passCount, 1);
  assert.deepEqual(metaWithNoise.matchedIds, ['meta']);

  const unknown = AdapterRegistry.classify({ 'record': { 'widget_id': 'x', 'value': '1' } });
  assert.equal(unknown.model, 'unknown');
  assert.equal(unknown.passCount, 0);
  assert.deepEqual(unknown.matchedIds, []);

  const ambiguous = AdapterRegistry.classify({
    'record': {
      ...META_REQUIRED,
      ...GOOGLE_REQUIRED
    }
  });
  assert.equal(ambiguous.model, 'ambiguous');
  assert.equal(ambiguous.passCount, 2);
  assert.deepEqual(ambiguous.matchedIds.sort(), ['google', 'meta']);
});

test('AdapterRegistry stream classifier preserves fall-through semantics while reordering confirmed hits', () => {
  const classifier = AdapterRegistry.createClassifier();

  for (let index = 0; index < 64; index += 1) {
    const google = classifier.classify({ 'record': GOOGLE_REQUIRED });
    assert.equal(google.model, 'google');
    assert.equal(google.passCount, 1);
  }

  const ambiguous = classifier.classify({
    'record': {
      ...META_REQUIRED,
      ...GOOGLE_REQUIRED
    }
  });
  assert.equal(ambiguous.model, 'ambiguous');
  assert.equal(ambiguous.passCount, 2);
  assert.deepEqual(ambiguous.matchedIds.sort(), ['google', 'meta']);

  const unknown = classifier.classify({ 'record': { 'Avg. CPC': 42, 'Conv. value': 31, 'Impr.': 100 } });
  assert.equal(unknown.model, 'unknown');
  assert.equal(unknown.passCount, 0);
  assert.deepEqual(unknown.matchedIds, []);

  const meta = classifier.classify({ 'record': META_REQUIRED });
  assert.equal(meta.model, 'meta');
  assert.equal(meta.passCount, 1);
});

test('SampleDetect.detect dispatches through CSV, NDJSON, and JSON parsers', async () => {
  const adapters = AdapterRegistry;
  const csv = [
    Object.keys(META_REQUIRED).join(','),
    Object.values(META_REQUIRED).join(',')
  ].join('\n');
  const ndjson = `${JSON.stringify(META_REQUIRED)}\n`;
  const json = JSON.stringify([META_REQUIRED]);

  const csvResult = await SampleDetect.detect({ 'adapters': adapters, 'blob': new Blob([csv]) });
  assert.equal(csvResult.model, 'meta');
  assert.equal(csvResult.recordType, 'spend_fact');

  const ndjsonResult = await SampleDetect.detect({ 'adapters': adapters, 'blob': new Blob([ndjson]) });
  assert.equal(ndjsonResult.model, 'meta');
  assert.equal(ndjsonResult.recordType, 'spend_fact');

  const jsonResult = await SampleDetect.detect({ 'adapters': adapters, 'blob': new Blob([json]) });
  assert.equal(jsonResult.model, 'meta');
  assert.equal(jsonResult.recordType, 'spend_fact');
});
