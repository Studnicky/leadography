/**
 * n3-store-adapter-rdf-star.test.ts — persisted graph restore coverage for
 * RDF-star annotation quads emitted by TieredGraphStore.serializeHotToNQuads().
 *
 * Run: npx tsx --test tests/unit/n3-store-adapter-rdf-star.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataFactory } from 'n3';

import { TieredGraphStore } from '../../src/graph/TieredGraphStore.js';

test('loadNQuads restores RDF-star quads emitted by serializeHotToNQuads', async () => {
  const graph = DataFactory.namedNode('urn:test:graph');
  const subject = DataFactory.namedNode('urn:test:subject');
  const predicate = DataFactory.namedNode('urn:test:predicate');
  const object = DataFactory.namedNode('urn:test:object');
  const annotationPredicate = DataFactory.namedNode('urn:test:confidence');
  const ordinaryPredicate = DataFactory.namedNode('urn:test:label');
  const quotedTriple = DataFactory.quad(subject, predicate, object);
  const annotationQuad = DataFactory.quad(quotedTriple, annotationPredicate, DataFactory.literal('0.97'), graph);
  const ordinaryQuad = DataFactory.quad(subject, ordinaryPredicate, DataFactory.literal('ordinary'), graph);

  const source = TieredGraphStore.oneTier();
  source.addQuads([ordinaryQuad, annotationQuad]);
  const payload = await source.serializeHotToNQuads();

  assert.match(payload, /<<\(/);

  const restored = TieredGraphStore.oneTier();
  const result = await restored.loadNQuads(payload);

  assert.equal(result.success, true, result.error?.message ?? 'loadNQuads failed');
  assert.equal(result.operationCount, 2);

  const quads = restored.rawStore.getQuads(null, null, null, graph);
  assert.equal(quads.length, 2);
  assert.ok(quads.some((quad) => { return quad.subject.equals(quotedTriple); }));
  assert.ok(quads.some((quad) => { return quad.object.value === 'ordinary'; }));
});

test('fromSnapshotQuads restores RDF-star quads without N-Quads reparse', async () => {
  const graph = DataFactory.namedNode('urn:test:graph:snapshot');
  const subject = DataFactory.namedNode('urn:test:subject:snapshot');
  const predicate = DataFactory.namedNode('urn:test:predicate:snapshot');
  const object = DataFactory.namedNode('urn:test:object:snapshot');
  const annotationPredicate = DataFactory.namedNode('urn:test:confidence:snapshot');
  const quotedTriple = DataFactory.quad(subject, predicate, object);
  const annotationQuad = DataFactory.quad(quotedTriple, annotationPredicate, DataFactory.literal('0.42'), graph);
  const ordinaryQuad = DataFactory.quad(subject, DataFactory.namedNode('urn:test:label:snapshot'), DataFactory.literal('ordinary'), graph);

  const source = TieredGraphStore.oneTier();
  source.addQuads([ordinaryQuad, annotationQuad]);

  const restored = await TieredGraphStore.fromSnapshotQuads(source.snapshotHotQuads());
  const quads = restored.rawStore.getQuads(null, null, null, graph);

  assert.equal(quads.length, 2);
  assert.ok(quads.some((quad) => { return quad.subject.equals(quotedTriple); }));
  assert.ok(quads.some((quad) => { return quad.object.value === 'ordinary'; }));
});
