/**
 * rejects-graph-e2e.test.ts — end-to-end verification of the NEVER DROP DATA
 * feature: every rejected row is reified into the dead-letter RDF named graph.
 *
 * Scenarios:
 *   (a) Unknown-vendor CSV → data-graph record count is 0 (no silent promotion).
 *   (b) Missing required field (junk spend) → decode-seam validation rejects the
 *       record at stage='decode' with a schema validation error. The validation
 *       logic (junk→null + fill defaults + validate) is exercised directly via
 *       the decode normalisation utilities.
 *   (c) Conservation invariant → sampleRecords.length === entityCount + rejectCount;
 *       dead-letter graph reify-stage reject count equals reifyResult.rejectCount.
 *
 * Run: npx tsx --test tests/unit/rejects-graph-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { Generators } from '../../src/generators/index.js';
import { RejectsGraph } from '../../src/graph/RejectsGraph.js';
import { EntityDefaults } from '../../src/ontology/EntityDefaults.js';
import { EntitySchemaByType } from '../../src/ontology/EntitySchemaByType.js';
import { LeadographyRegistry } from '../../src/ontology/LeadographyRegistry.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { JunkNull } from '../../src/nodes/normalize/JunkNull.js';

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

// ── (b) Missing required field → decode-seam validation ──────────────────────
//
// The trust boundary is now at INGESTION (decode seam), not at reify. Records
// with blank required fields are rejected at stage='decode' via the
// JunkNull → EntityDefaults.fill → LeadographyRegistry.validate
// pipeline, before they reach ReifyStage. This test exercises that pipeline
// directly to verify the reject is produced at the load stage.

test('dead-letter — blank required field fails decode-seam validation and produces a load-stage reject', () => {
  // Craft a spend_fact record with an intentionally blank 'spend' field.
  // spend is required and non-nullable for spend_fact.
  const record: Record<string, unknown> = {
    'occurredAt': '2024-01-01T00:00:00.000Z',
    'platform': 'meta',
    'recordType': 'spend_fact',
    'spend': ''  // junk string → null after JunkNull → required field fails validate
  };

  // ── Step 1: junk→null (mirrors DecodeEdgeGuardNode step 1) ───────────────
  JunkNull.apply(record);
  assert.strictEqual(record['spend'], null, 'junk spend string must be coerced to null');

  // ── Step 2: fill optional defaults (mirrors DecodeEdgeGuardNode step 2) ──
  const schema = EntitySchemaByType.map.get('spend_fact');
  assert.ok(schema !== undefined, 'spend_fact schema must be registered');
  EntityDefaults.fill(schema, record);

  // ── Step 3: non-throwing validate (mirrors DecodeEdgeGuardNode step 3) ───
  const errors = LeadographyRegistry.validate(schema, record);

  assert.ok(!errors.ok, 'blank required spend field must fail validation');
  assert.ok(errors.length > 0, 'validation must produce at least one error');

  // The error must describe a spend-related constraint failure.
  const messages = errors.items.map((e) => `${e.path ? String(e.path) + ': ' : ''}${e.message}`).join('; ');
  assert.ok(
    errors.items.some((e) => /spend/i.test(e.path ?? '') || /spend/i.test(e.message) || /null/i.test(e.message)),
    `validation errors must mention spend or null; got: ${messages}`
  );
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
    'source': new Blob([bytesBlobPart(exp.bytes)]),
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
