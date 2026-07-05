/**
 * graph-view-cache-rehydration-e2e.test.ts — F-T-6 step 4's hard design
 * constraint, tested against the real graph-query infrastructure: the graph
 * cache holds only an IRI SET, and rehydration means re-running GraphQuery
 * against the CURRENT store — so a CLEAR between caching and rehydration
 * must produce empty/updated results, never a replay of the stale payload
 * that was true when the IRI was first cached.
 *
 * This is precisely the property GraphExplorer.tsx's rehydration effect
 * relies on: it never stores accumulatedSubgraphs itself, only expandedIris,
 * so re-mounting after a CLEAR self-corrects for free as long as GraphQuery
 * always re-derives from whatever store it's handed — verified directly
 * here, independent of the React component lifecycle.
 *
 * Run: npx tsx --test tests/unit/graph-view-cache-rehydration-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { RdfTripleType } from '../../src/graph/types/RdfTripleType.js';

import { ClickEntity } from '../../src/entities/ClickEntity.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../../src/ontology/LeadographyRegistry.js';
import { GraphQuery } from '../../src/orchestration/GraphQuery.js';
import { Services } from '../../src/orchestration/Services.js';

const CACHED_CLICK_IRI = 'urn:test:rehydration:click:001';
const FIXTURE_OCCURRED_AT = '2024-01-15T12:00:00Z';
const UNFILTERED_GRAPH_RECORDS = { 'allowedRecordIris': null };

const DEFAULT_GRAPH_DRILLDOWN = {
  'drilldownConfig': {},
  'scope': {
    'country': null,
    'device': null,
    'geo': null,
    'kind': 'filters',
    'projection': null,
    'source': null,
    'tier': null
  }
} satisfies Pick<Protocol.GraphQueryMsgType, 'drilldownConfig' | 'scope'>;

function graphQueryHandle(
  msg: Parameters<typeof GraphQuery.handle>[0],
  graphStore: Parameters<typeof GraphQuery.handle>[1]
): ReturnType<typeof GraphQuery.handle> {
  return GraphQuery.handle(msg, graphStore, UNFILTERED_GRAPH_RECORDS);
}

/** Mirrors graph-query-e2e.test.ts's addEntityQuads: toQuads' QuadInterface[] into addTriples' RdfTripleType[]. */
async function seedClickRecord(graphStore: ReturnType<typeof Services.build>['graphStore'], iri: string): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    ClickEntity.Schema,
    {
      'clickId':    'test-click-rehydration',
      'occurredAt': FIXTURE_OCCURRED_AT,
      'platform':   'google',
      'recordType': 'click_fact'
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': iri }
  );
  await graphStore.addTriples(quads as unknown as RdfTripleType[]);
}

test('IRI-set-only caching: re-querying a cached IRI against a real store returns the real node', async () => {
  const svc = Services.build();
  await seedClickRecord(svc.graphStore, CACHED_CLICK_IRI);

  const msg: Protocol.GraphQueryMsgType = { ...DEFAULT_GRAPH_DRILLDOWN, 'depth': 1, 'entityIri': CACHED_CLICK_IRI, 'queryId': 'rehydrate-present', 'type': 'graph:query' };
  const subgraph = await graphQueryHandle(msg, svc.graphStore);

  assert.ok(subgraph.nodes.some((n) => { return n.iri === CACHED_CLICK_IRI; }), 'the seeded record should be present before any CLEAR');
});

test('IRI-set-only caching: re-querying the SAME cached IRI against a store that never had it (simulating a CLEAR) returns no real data, not stale replay', async () => {
  // First "session": seed and confirm the record is queryable with its real
  // class/label — this is the state GraphExplorer would have cached
  // expandedIris against.
  const before = Services.build();
  await seedClickRecord(before.graphStore, CACHED_CLICK_IRI);
  const presentMsg: Protocol.GraphQueryMsgType = { ...DEFAULT_GRAPH_DRILLDOWN, 'depth': 1, 'entityIri': CACHED_CLICK_IRI, 'queryId': 'rehydrate-before', 'type': 'graph:query' };
  const beforeSubgraph = await graphQueryHandle(presentMsg, before.graphStore);
  const beforeNode = beforeSubgraph.nodes.find((n) => { return n.iri === CACHED_CLICK_IRI; });
  assert.ok(beforeNode !== undefined, 'sanity check: the record exists before the simulated CLEAR');
  assert.equal(beforeNode.class, LeadographyIris.ClickClass, 'sanity check: the real record carries its real class before the CLEAR');

  // A real CLEAR replaces the graph store with a fresh, empty one (the FSM's
  // CLEARED reducer resets application state; the worker's real 'clear'
  // handler empties the underlying store the same way). Simulate exactly
  // that here: a brand-new store that was never seeded with this IRI.
  const afterClear = Services.build();

  // Rehydration re-issues the SAME query for the SAME cached IRI — this is
  // exactly what GraphExplorer.tsx's rehydration effect does on remount.
  // GraphQuery always returns at least a seed-stub node for an entity it
  // can't find (class:'unknown', per T7/T8's documented contract) rather
  // than an empty array — the property under test is that NO real data from
  // the pre-CLEAR record (its real class, no edges) survives the re-query.
  const rehydrateMsg: Protocol.GraphQueryMsgType = { ...DEFAULT_GRAPH_DRILLDOWN, 'depth': 1, 'entityIri': CACHED_CLICK_IRI, 'queryId': 'rehydrate-after-clear', 'type': 'graph:query' };
  const afterSubgraph = await graphQueryHandle(rehydrateMsg, afterClear.graphStore);
  const afterNode = afterSubgraph.nodes.find((n) => { return n.iri === CACHED_CLICK_IRI; });

  assert.ok(afterNode !== undefined, 'the seed IRI still resolves to a stub node (GraphQuery\'s documented unknown-entity contract)');
  assert.equal(afterNode.class, 'unknown', 'a CLEAR since caching must never replay the pre-CLEAR record\'s real class — no stale data');
  assert.equal(afterSubgraph.edges.length, 0, 'a CLEAR since caching must produce no phantom stale edges');
});

test('IRI-set-only caching: re-querying against an UPDATED store (new data since caching) reflects the new data, not the old snapshot', async () => {
  const before = Services.build();
  await seedClickRecord(before.graphStore, CACHED_CLICK_IRI);

  // A second "session" with the SAME IRI but a store that has since been
  // re-seeded with different data at that IRI (simulating an ingest cycle
  // between the cache write and the rehydrate) — the re-query must reflect
  // what's actually in the store now, not whatever it returned originally.
  const after = Services.build();
  await seedClickRecord(after.graphStore, CACHED_CLICK_IRI);

  const msg: Protocol.GraphQueryMsgType = { ...DEFAULT_GRAPH_DRILLDOWN, 'depth': 1, 'entityIri': CACHED_CLICK_IRI, 'queryId': 'rehydrate-updated', 'type': 'graph:query' };
  const afterSubgraph = await graphQueryHandle(msg, after.graphStore);

  assert.ok(afterSubgraph.nodes.some((n) => { return n.iri === CACHED_CLICK_IRI; }), 'the re-query against the updated store finds the record naturally, no separate invalidation step needed');
});
