/**
 * coref-stage-e2e.test.ts — behavioral tests for CorefStage against the real
 * InMemoryVecStore and TieredGraphStore.
 *
 * StubEmbedder (used by Services.build() in Node) always returns an all-zero
 * vector, so cosine similarity between any two embedder-produced vectors is
 * degenerate (denom=0 → score=0). To exercise the real threshold-band logic,
 * vectors are upserted directly into `services.config.vectorCollection` —
 * the exact collection EmbedStage writes into in production — bypassing the
 * embedder. This proves CorefStage reads from the same collection production
 * writes to (the root cause of F-X-16: EntityCandidateIndex previously
 * defaulted to a different, always-empty collection).
 *
 * Run: npx tsx --test tests/unit/coref-stage-e2e.test.ts
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { RdfTripleType } from '../../src/graph/types/RdfTripleType.js';

import { CorefStage } from '../../src/orchestration/CorefStage.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { LineageQuery } from '../../src/orchestration/lineageQuery.js';
import { Services } from '../../src/orchestration/Services.js';
import { CorrelationEntity } from '../../src/semantic/CorrelationEntity.js';

const OWL_SAME_AS = `${LeadographyIris.OWL}sameAs`;

const IRI_A = 'urn:test:coref:record:a';
const IRI_B = 'urn:test:coref:record:b';
const IRI_C = 'urn:test:coref:record:c';

function quadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
  const result: RdfTripleType[] = [];
  for (const q of quads) {
    const { graph, object, predicate, subject } = q;
    if (graph.termType === 'NamedNode') {
      result.push({ 'graph': graph, 'object': object, 'predicate': predicate, 'subject': subject });
    } else {
      result.push({ 'object': object, 'predicate': predicate, 'subject': subject });
    }
  }
  return result;
}

describe('CorefStage — vector-cosine candidate search + owl:sameAs assertion', () => {

  it('links two near-duplicate vectors via owl:sameAs (score ≥ corefAutoThreshold)', async () => {
    const services = Services.build();
    const collection = services.config.vectorCollection;
    const dims = services.embedder.dimensions;

    await services.vecStore.connect();
    await services.vecStore.createCollection(collection, dims);

    // A and B are near-identical unit vectors (cosine ≈ 1.0, well above the
    // default corefAutoThreshold=0.9). C is orthogonal (cosine = 0).
    const vecA = new Float32Array(dims);
    vecA[0] = 1;
    const vecB = new Float32Array(dims);
    vecB[0] = 0.999;
    vecB[1] = 0.045;
    const vecC = new Float32Array(dims);
    vecC[dims - 1] = 1;

    await services.vecStore.upsert(collection, [
      { 'id': IRI_A, 'vector': vecA },
      { 'id': IRI_B, 'vector': vecB },
      { 'id': IRI_C, 'vector': vecC }
    ]);

    const result = await CorefStage.run({
      'batchSize': 10,
      'iris': [IRI_A, IRI_B, IRI_C],
      'onProgress': () => {},
      'services': services
    });

    assert.ok(result.sameAsCount > 0, 'must find at least one auto sameAs link');

    // Behavioral check via the SAME query the trace-lineage capability and the
    // EvidenceView duplicate badge use — proves the assertion is reachable
    // through the real identity-cluster query path, not just present as a raw quad.
    const entries = await LineageQuery.run(IRI_A, services.graphStore);
    const identityIris = entries.filter((e) => { return e.relation === 'identity'; }).map((e) => { return e.iri; });
    assert.ok(identityIris.includes(IRI_B), 'A and B must be linked as identity co-references');
    assert.ok(!identityIris.includes(IRI_C), 'A and C (orthogonal vectors) must NOT be linked');

    const nquads = await services.graphStore.serializeHotToNQuads();
    assert.ok(nquads.includes(OWL_SAME_AS), 'identity graph must contain an owl:sameAs assertion');
  });

  it('does not link vectors below corefAmbiguousMin', async () => {
    const services = Services.build();
    const collection = services.config.vectorCollection;
    const dims = services.embedder.dimensions;

    await services.vecStore.connect();
    await services.vecStore.createCollection(collection, dims);

    const vecX = new Float32Array(dims);
    vecX[0] = 1;
    const vecY = new Float32Array(dims);
    vecY[dims - 1] = 1;

    const IRI_X = 'urn:test:coref:record:x';
    const IRI_Y = 'urn:test:coref:record:y';

    await services.vecStore.upsert(collection, [
      { 'id': IRI_X, 'vector': vecX },
      { 'id': IRI_Y, 'vector': vecY }
    ]);

    const result = await CorefStage.run({
      'batchSize': 10,
      'iris': [IRI_X, IRI_Y],
      'onProgress': () => {},
      'services': services
    });

    assert.strictEqual(result.sameAsCount, 0, 'orthogonal vectors must not produce a sameAs link');
    assert.strictEqual(result.ambiguousCount, 0, 'orthogonal vectors must not even register as ambiguous');
  });

  it('is a no-op for an empty iris list', async () => {
    const services = Services.build();
    const result = await CorefStage.run({
      'batchSize': 10,
      'iris': [],
      'onProgress': () => {},
      'services': services
    });
    assert.deepStrictEqual(result, { 'ambiguousCount': 0, 'sameAsCount': 0 });
  });

  // F-PERF-6: this closes the one open risk flagged before deleting
  // ReifyEntitiesNode's redundant inline coref block — writing the exact same
  // CorrelationEntity.assert() result twice (the realistic remaining risk once
  // CorefStage is the sole caller: an at-least-once retry or a re-run over
  // already-correlated IRIs) must not create duplicate or corrupted graph state.
  it('CorrelationEntity.assert is idempotent: writing the same pair twice does not duplicate triples', async () => {
    const services = Services.build();

    const args: CorrelationEntity.AssertArgsType = {
      'confidence': 0.97,
      'confirmingSourceCount': 1,
      'credibility': 'B',
      'generatedAtIso': '2026-01-01T00:00:00.000Z',
      'matchStrategy': 'vector-cosine',
      'predicate': 'sameAs',
      'reliability': '2',
      'subjectIri': 'urn:test:coref:idempotency:a',
      'targetIri': 'urn:test:coref:idempotency:b'
    };

    const writeOnce = async (): Promise<void> => {
      const result = CorrelationEntity.assert(args);
      await services.graphStore.addTriples(quadsToTriples(result.correlationQuads));
      await services.graphStore.addTriples(quadsToTriples(result.provenanceQuads));
    };

    await writeOnce();
    const afterFirst = await services.graphStore.serializeHotToNQuads();

    await writeOnce();
    const afterSecond = await services.graphStore.serializeHotToNQuads();

    assert.equal(afterSecond, afterFirst, 'a repeated assert+write for the same pair must not grow or alter the graph');
  });

});
