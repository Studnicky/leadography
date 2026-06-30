/**
 * rejects-graph-e2e.test.ts — end-to-end verification of the NEVER DROP DATA
 * feature: every rejected row is reified into the dead-letter RDF named graph.
 *
 * Scenarios:
 *   (a) Unknown-vendor CSV → data-graph record count is 0 (no silent promotion).
 *   (b) Missing required field for a known vendor → ≥1 dead-letter reject with
 *       rejectReason matching /missing required field/ and rejectStage='reify'.
 *   (c) Conservation invariant → sampleRecords.length === entityCount + rejectCount;
 *       dead-letter graph reify-stage reject count equals rejectCount.
 *
 * Run: npx tsx --test tests/unit/rejects-graph-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { RejectsGraph } from '../../src/graph/RejectsGraph.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── (a) Unknown-vendor CSV: no data-graph records ────────────────────────────

test('dead-letter — unknown-vendor CSV produces zero data-graph triples', async () => {
  const csvContent = [
    'widget_id,foo_metric,baz_count,qux_label,zorp_value',
    '001,42,7,alpha,0.5',
    '002,13,3,beta,1.2',
    '003,99,0,gamma,0.0'
  ].join('\n');

  const source: SourcePayload.Type = {
    'fileId': 'dead-letter-unknown-vendor',
    'fileName': 'unknown_vendor.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csvContent.length,
    'source': new Blob([csvContent], { 'type': 'text/csv' }),
    'uploadedAt': Date.now()
  };

  const services = Services.build();
  const { graphStore, sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': [source]
  });

  // Run reify on whatever sample was captured (should be empty for unknown vendor).
  const reifyResult = await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': sampleRecords,
    'services': services
  });
  // Persist any reify-level rejects.
  await RejectsGraph.write(reifyResult.rejects, graphStore);

  // Query data graph — unknown vendor rows must not silently become data triples.
  const dataQuery = 'SELECT ?s WHERE { GRAPH <urn:leadography:graph:data> { ?s ?p ?o } } LIMIT 1';
  const dataResult = await graphStore.sparqlSelect(dataQuery);
  const dataTripleCount = dataResult.success && dataResult.data !== null
    ? dataResult.data.length
    : 0;

  assert.equal(
    dataTripleCount,
    0,
    'unknown-vendor CSV must produce zero data-graph triples'
  );
});

// ── (b) Missing required field → dead-letter graph has reify rejects ─────────

test('dead-letter — missing required field for known vendor creates dead-letter rejects with stage=reify', async () => {
  // Craft spend_fact records with an intentionally blank 'spend' field
  // (spend is required for spend_fact). 'recordType' and 'occurredAt' are also
  // required, so we leave 'spend' empty to trigger the missing-required-field throw.
  const records: Record<string, unknown>[] = [
    {
      'occurredAt': '2024-01-01T00:00:00.000Z',
      'platform': 'meta',
      'recordType': 'spend_fact',
      'spend': ''         // intentionally blank — must cause forRecord throw
    },
    {
      'occurredAt': '2024-01-01T00:00:00.000Z',
      'platform': 'meta',
      'recordType': 'spend_fact',
      'spend': ''         // second blank record
    }
  ];

  const services = Services.build();

  const reifyResult = await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': records,
    'services': services
  });

  // At least one record should have been rejected.
  assert.ok(reifyResult.rejectCount > 0, 'rejectCount must be > 0 for records with blank required fields');

  // Persist the reify-level rejects to dead-letter graph.
  await RejectsGraph.write(reifyResult.rejects, services.graphStore);

  // Query dead-letter graph for reify-stage rejects.
  const deadLetterQuery = [
    'SELECT ?reject ?reason ?stage WHERE {',
    '  GRAPH <urn:leadography:graph:dead-letter> {',
    '    ?reject <urn:leadography:predicate:rejectReason> ?reason .',
    '    ?reject <urn:leadography:predicate:rejectStage> ?stage',
    '  }',
    '}'
  ].join(' ');

  const dlResult = await services.graphStore.sparqlSelect(deadLetterQuery);
  assert.ok(dlResult.success, 'dead-letter SPARQL query must succeed');
  assert.ok(dlResult.data !== null, 'dead-letter SPARQL result data must not be null');

  // Find reify-stage rejects with "missing required field" in the reason.
  const reifyRejects = dlResult.data.filter((binding) => {
    const stage = binding.bindings['stage'];
    const reason = binding.bindings['reason'];
    if (stage === undefined || reason === undefined) { return false; }
    return stage.value === 'reify' && /missing required field/i.test(reason.value);
  });

  assert.ok(
    reifyRejects.length > 0,
    `dead-letter graph must contain ≥1 reify-stage reject with reason matching /missing required field/; got ${String(dlResult.data.length)} total bindings`
  );

  // Verify stage value is always 'reify' for those rejects.
  for (const binding of reifyRejects) {
    const stage = binding.bindings['stage'];
    assert.ok(stage !== undefined, 'stage binding must be defined');
    assert.equal(stage.value, 'reify', 'rejectStage must equal "reify"');
  }
});

// ── (c) Conservation invariant ────────────────────────────────────────────────

test('dead-letter — conservation: sampleRecords.length === entityCount + rejectCount', async () => {
  // Use a small controlled bundle (2 ad-only platforms, low count) so the test
  // is fast while still producing enough rows to validate the invariant.
  const ALL_PLATFORMS = Generators.listPlatforms();
  const adOnlyPlatforms: PlatformId.Type[] = ALL_PLATFORMS
    .filter((p) => p.recordTypes.length > 0 && p.recordTypes.every((rt) => rt === 'spend_fact'))
    .map((p) => p.id)
    .slice(0, 2);

  // Fall back to all platforms if no ad-only platforms are registered.
  const platforms = adOnlyPlatforms.length > 0 ? adOnlyPlatforms : ALL_PLATFORMS.map((p) => p.id).slice(0, 2);

  const bundle = await Generators.generateBundle({
    'options': { 'count': 50, 'seed': 4242 },
    'platforms': platforms
  });

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-conservation-test`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  }));

  const services = Services.build();
  const { sampleRecords } = await runIngest({
    'graph': false,
    'services': services,
    'sources': sources
  });

  const reifyResult = await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': sampleRecords,
    'services': services
  });

  // Persist reify-level rejects to dead-letter graph so we can query them.
  await RejectsGraph.write(reifyResult.rejects, services.graphStore);

  // Conservation invariant: every record was either accepted or rejected.
  assert.equal(
    sampleRecords.length,
    reifyResult.entityCount + reifyResult.rejectCount,
    `conservation: sampleRecords.length (${String(sampleRecords.length)}) must equal entityCount (${String(reifyResult.entityCount)}) + rejectCount (${String(reifyResult.rejectCount)})`
  );

  // Dead-letter graph reify-stage reject count must equal reifyResult.rejectCount.
  const deadLetterQuery = [
    'SELECT ?reject ?stage WHERE {',
    '  GRAPH <urn:leadography:graph:dead-letter> {',
    '    ?reject <urn:leadography:predicate:rejectStage> ?stage',
    '  }',
    '}'
  ].join(' ');

  const dlResult = await services.graphStore.sparqlSelect(deadLetterQuery);
  assert.ok(dlResult.success, 'dead-letter SPARQL query must succeed');
  assert.ok(dlResult.data !== null, 'dead-letter SPARQL result data must not be null');

  const reifyStageRejects = dlResult.data.filter((binding) => {
    const stage = binding.bindings['stage'];
    return stage !== undefined && stage.value === 'reify';
  });

  assert.equal(
    reifyStageRejects.length,
    reifyResult.rejectCount,
    `dead-letter graph reify-stage reject count (${String(reifyStageRejects.length)}) must equal reifyResult.rejectCount (${String(reifyResult.rejectCount)})`
  );

  // Data-graph distinct subject count must be ≤ entityCount.
  const dataQuery = 'SELECT DISTINCT ?s WHERE { GRAPH <urn:leadography:graph:data> { ?s ?p ?o } }';
  const dataResult = await services.graphStore.sparqlSelect(dataQuery);
  const distinctSubjectCount = dataResult.success && dataResult.data !== null
    ? dataResult.data.length
    : 0;

  assert.ok(
    distinctSubjectCount <= reifyResult.entityCount,
    `data-graph distinct subjects (${String(distinctSubjectCount)}) must be ≤ entityCount (${String(reifyResult.entityCount)})`
  );
});
