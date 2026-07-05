/**
 * GraphQuery — uncapped traversal + full-graph load tests (F-M-4).
 *
 * `handle()` previously silently capped a single-seed BFS at `DEFAULT_LIMIT=500`
 * nodes and `MAX_DEPTH=3` hops — an explicit product directive rejects any
 * LOD/capping approach, so full-fidelity exploration is the target. Verifies:
 *
 *  - `handle()`'s single-seed BFS no longer silently caps at 500 nodes when
 *    no `limit` is supplied (a synthetic 600-spoke hub-and-spoke fixture,
 *    built against a minimal in-memory `GraphStoreAdapterInterface`, so the
 *    test is deterministic and fast rather than depending on generator data
 *    happening to concentrate 500+ records on one campaign).
 *  - the new `GraphQuery.FULL_GRAPH_SENTINEL` path (`_handleFull`) loads
 *    every individual record via a REAL, reified graph store from the real
 *    ingest pipeline — not a seed-dependent BFS — matching the exact
 *    "count nodes rendered vs. actual records in the dataset" live-verify
 *    F-M-4 itself demands (step 5).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import { DataFactory } from 'n3';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { GraphStoreAdapterInterface } from '../../src/graph/types/GraphStoreAdapterInterface.js';
import type { ModificationResultType, OperationResultType, QueryResultType } from '../../src/graph/types/OperationResultType.js';
import type { QuadPatternType, RdfTripleType } from '../../src/graph/types/RdfTripleType.js';
import type { SparqlBindingType } from '../../src/graph/types/SparqlBindingType.js';

import { Generators } from '../../src/generators/index.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { GraphQuery } from '../../src/orchestration/GraphQuery.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { Services } from '../../src/orchestration/Services.js';

// ── Minimal in-memory GraphStoreAdapterInterface fake ─────────────────────────
// Only `getTriples` is exercised by GraphQuery; every other method throws if
// ever called, so an unexpected dependency on them fails loudly, not silently.

class FakeGraphStore implements GraphStoreAdapterInterface {

  readonly #triples: readonly RdfTripleType[];

  constructor(triples: readonly RdfTripleType[]) {
    this.#triples = triples;
  }

  async getTriples(pattern: QuadPatternType): Promise<QueryResultType<readonly RdfTripleType[]>> {
    await Promise.resolve();
    const matches = this.#triples.filter((t) => {
      if (pattern.graph !== undefined && pattern.graph !== null && (t.graph === undefined || t.graph.value !== pattern.graph.value)) { return false; }
      if (pattern.subject !== undefined && t.subject.value !== pattern.subject.value) { return false; }
      if (pattern.predicate !== undefined && t.predicate.value !== pattern.predicate.value) { return false; }
      if (pattern.object !== undefined && t.object.value !== pattern.object.value) { return false; }
      return true;
    });
    return { 'data': matches, 'error': null, 'operationCount': 1, 'resultCount': matches.length, 'success': true };
  }

  async addTriples(): Promise<ModificationResultType> { throw new Error('FakeGraphStore: addTriples not used by GraphQuery'); }
  async connect(): Promise<OperationResultType> { throw new Error('FakeGraphStore: connect not used by GraphQuery'); }
  async disconnect(): Promise<OperationResultType> { throw new Error('FakeGraphStore: disconnect not used by GraphQuery'); }
  async healthCheck(): Promise<OperationResultType> { throw new Error('FakeGraphStore: healthCheck not used by GraphQuery'); }
  async loadNQuads(): Promise<ModificationResultType> { throw new Error('FakeGraphStore: loadNQuads not used by GraphQuery'); }
  async removeTriples(): Promise<ModificationResultType> { throw new Error('FakeGraphStore: removeTriples not used by GraphQuery'); }
  async sparqlAsk(): Promise<QueryResultType<boolean>> { throw new Error('FakeGraphStore: sparqlAsk not used by GraphQuery'); }
  async sparqlConstruct(): Promise<QueryResultType<readonly RdfTripleType[]>> { throw new Error('FakeGraphStore: sparqlConstruct not used by GraphQuery'); }
  async sparqlDescribe(): Promise<QueryResultType<readonly RdfTripleType[]>> { throw new Error('FakeGraphStore: sparqlDescribe not used by GraphQuery'); }
  async sparqlSelect(): Promise<QueryResultType<readonly SparqlBindingType[]>> { throw new Error('FakeGraphStore: sparqlSelect not used by GraphQuery'); }
  async sparqlUpdate(): Promise<ModificationResultType> { throw new Error('FakeGraphStore: sparqlUpdate not used by GraphQuery'); }

}

const SPOKE_COUNT = 600;
const UNFILTERED_GRAPH_RECORDS = { 'allowedRecordIris': null };

function graphQueryHandle(
  msg: Parameters<typeof GraphQuery.handle>[0],
  graphStore: Parameters<typeof GraphQuery.handle>[1]
): ReturnType<typeof GraphQuery.handle> {
  return GraphQuery.handle(msg, graphStore, UNFILTERED_GRAPH_RECORDS);
}

/** Builds a synthetic campaign hub with SPOKE_COUNT click_fact records all sharing one campaignId. */
function buildHubAndSpokeStore(): { 'hubIri': string; 'store': FakeGraphStore } {
  const dataGraph = DataFactory.namedNode(LeadographyIris.dataGraph);
  const campaignId = 'camp-1';
  const hubIri = `${LeadographyIris.CampaignClass}:${campaignId}`;
  const triples: RdfTripleType[] = [];

  for (let i = 0; i < SPOKE_COUNT; i++) {
    const subject = DataFactory.namedNode(`urn:leadography:record:click:${String(i)}`);
    triples.push({
      'graph': dataGraph,
      'object': DataFactory.literal('click_fact'),
      'predicate': DataFactory.namedNode(LeadographyIris.recordTypePred),
      'subject': subject
    });
    triples.push({
      'graph': dataGraph,
      'object': DataFactory.literal(campaignId),
      'predicate': DataFactory.namedNode(LeadographyIris.campaignIdPred),
      'subject': subject
    });
  }

  return { 'hubIri': hubIri, 'store': new FakeGraphStore(triples) };
}

// ── Tests: uncapped single-seed BFS ─────────────────────────────────────────────

describe('GraphQuery.handle — uncapped single-seed traversal (F-M-4)', () => {

  it('does not silently cap at 500 nodes when no limit is supplied (601-node hub-and-spoke fixture)', async () => {
    const { hubIri, store } = buildHubAndSpokeStore();

    const result = await graphQueryHandle(
      { 'depth': 1, 'entityIri': hubIri, 'queryId': 'q1', 'type': 'graph:query' },
      store
    );

    // 1 hub + SPOKE_COUNT spokes, all in one hop — exceeds the old DEFAULT_LIMIT=500.
    assert.equal(result.nodesExplored, SPOKE_COUNT + 1, `expected ${String(SPOKE_COUNT + 1)} nodes explored (no silent cap), got ${String(result.nodesExplored)}`);
    assert.ok(result.nodesExplored > 500, 'must genuinely exceed the old 500-node default cap');
  });

  it('still honors an explicit caller-supplied limit (the cap is opt-in, not removed entirely)', async () => {
    const { hubIri, store } = buildHubAndSpokeStore();

    const result = await graphQueryHandle(
      { 'depth': 1, 'entityIri': hubIri, 'limit': 50, 'queryId': 'q2', 'type': 'graph:query' },
      store
    );

    assert.ok(result.nodesExplored <= 50, `expected an explicit limit=50 to still bound the query, got ${String(result.nodesExplored)}`);
  });

  it('filters hub spokes to the drilldown-derived allowed record set', async () => {
    const { hubIri, store } = buildHubAndSpokeStore();
    const allowedIri = 'urn:leadography:record:click:7';

    const result = await GraphQuery.handle(
      { 'depth': 1, 'entityIri': hubIri, 'queryId': 'q2-filtered-hub', 'type': 'graph:query' },
      store,
      { 'allowedRecordIris': new Set([allowedIri]) }
    );

    const returnedIris = new Set(result.nodes.map((node) => { return node.iri; }));
    assert.deepEqual(returnedIris, new Set([hubIri, allowedIri]));
    assert.equal(result.edges.length, 1);
    assert.equal(result.edges[0]?.dst, allowedIri);
  });

  it('filters full graph loads to the drilldown-derived allowed record set', async () => {
    const { hubIri, store } = buildHubAndSpokeStore();
    const allowedIri = 'urn:leadography:record:click:11';

    const result = await GraphQuery.handle(
      { 'depth': 1, 'entityIri': GraphQuery.FULL_GRAPH_SENTINEL, 'queryId': 'q2-filtered-full', 'type': 'graph:query' },
      store,
      { 'allowedRecordIris': new Set([allowedIri]) }
    );

    const returnedIris = new Set(result.nodes.map((node) => { return node.iri; }));
    assert.deepEqual(returnedIris, new Set([allowedIri, hubIri]));
    for (const edge of result.edges) {
      assert.ok(returnedIris.has(edge.src), 'filtered full graph edges must not reference a removed source node');
      assert.ok(returnedIris.has(edge.dst), 'filtered full graph edges must not reference a removed destination node');
    }
  });

});

// ── Tests: full-fidelity load against a real reified graph store ───────────────

describe('GraphQuery.handle — FULL_GRAPH_SENTINEL full-fidelity load (F-M-4)', () => {

  it('loads every individual record from a real ingest run, not a sampled/capped subset', { 'timeout': 60_000 }, async () => {
    const platforms = Generators.listPlatforms()
      .filter((p) => {return p.id === 'everflow' || p.id === 'meta' || p.id === 'hubspot';})
      .map((p) => {return p.id;});
    assert.ok(platforms.length === 3, 'expected the 3 selected platforms to exist in the registry');

    const bundle = await Generators.generateBundle({ 'options': { 'count': 300, 'seed': 1337 }, 'platforms': platforms });
    const sources: SourcePayload.Type[] = bundle.map((exp) => {return {
      'fileId': `${exp.platform}-1337`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([bytesBlobPart(exp.bytes)]),
      'uploadedAt': Date.now()
    };});

    const services = Services.build();
    const { graphStore, metrics } = await runIngest({ 'services': services, 'sources': sources });

    // Independent record count from the fold accumulator (totalDelta=1 per record) —
    // computed by a wholly different code path than GraphQuery, so this is a real
    // cross-check, not a circular one.
    let totalRecordsFromFold = 0;
    for (const bucket of Object.values(metrics)) {
      totalRecordsFromFold += bucket.counters.totalCount;
    }
    assert.ok(totalRecordsFromFold > 500, `test fixture must exceed the old 500-node cap; got ${String(totalRecordsFromFold)} folded records`);

    const result = await graphQueryHandle(
      { 'depth': 0, 'entityIri': GraphQuery.FULL_GRAPH_SENTINEL, 'queryId': 'q3', 'type': 'graph:query' },
      graphStore
    );

    assert.ok(
      result.nodesExplored >= totalRecordsFromFold,
      `full-graph load must surface at least every folded record (${String(totalRecordsFromFold)}), got ${String(result.nodesExplored)}`
    );

    // Every record type contributed by the selected platforms shows up as a
    // decoded node class — full fidelity across record types, not just volume.
    const classesPresent = new Set(result.nodes.map((n) => {return n.class;}));
    assert.ok(classesPresent.has(LeadographyIris.PostbackClass), 'everflow/meta postback_fact records must appear as PostbackClass nodes');
    assert.ok(classesPresent.has(LeadographyIris.SpendClass), 'meta spend_fact records must appear as SpendClass nodes');
    assert.ok(classesPresent.has(LeadographyIris.LeadClass), 'hubspot lead_fact records must appear as LeadClass nodes');
  });

});
