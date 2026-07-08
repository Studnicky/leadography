/**
 * graph-query-e2e.test.ts — behavioral tests for GraphQuery against the real
 * in-memory graph store.
 *
 * Fixtures are seeded via `LeadographyRegistry.toQuads()` so quads carry the
 * same XSD-typed literals that `fromQuads` expects. This ensures the decode
 * path assigns correct ontology classes and labels in assertions.
 *
 * Three core topologies are exercised:
 *
 *   T1 — Identity cluster: click + coref lead via owl:sameAs (identity graph).
 *   T2 — Provenance chain: postback wasDerivedFrom spend (provenance graph).
 *   T3 — Join-key edge: click + postback share the same clickId value (data graph).
 *
 * Additional topologies:
 *   T4 — Edge filter: excludePredicates=[owl:sameAs] prunes identity edges.
 *   T5 — Depth=2 multi-hop: click → postback (clickId join) → spend (provenance).
 *   T6 — Depth=0: root only, no edges.
 *   T7 — Unknown entity: no data-graph quads → class:unknown, no throw.
 *   T8 — Real reified graph: no crash, well-formed result.
 *
 * Run: npx tsx --test tests/e2e/graph-query-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import { DataFactory } from 'n3';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { RdfTripleType } from '../../src/graph/types/RdfTripleType.js';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { ClickEntity } from '../../src/entities/ClickEntity.js';
import { LeadEntity } from '../../src/entities/LeadEntity.js';
import { PostbackEntity } from '../../src/entities/PostbackEntity.js';
import { SpendEntity } from '../../src/entities/SpendEntity.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { Generators } from '../../src/generators/index.js';
import { GraphQuery } from '../../src/orchestration/GraphQuery.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { LeadographyRegistry } from '../../src/ontology/LeadographyRegistry.js';
import { buildInProcessTransport, buildQueryClient, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

// ── IRI aliases ───────────────────────────────────────────────────────────────

const OWL_SAME_AS           = `${LeadographyIris.OWL}sameAs` as const;
const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;

// ── DataFactory helpers ───────────────────────────────────────────────────────

const nn = DataFactory.namedNode.bind(DataFactory);

// ── Fixture IRIs + key values ─────────────────────────────────────────────────

const CLICK_IRI       = 'urn:test:graph:click:001';
const LEAD_IRI        = 'urn:test:graph:lead:001';
const POSTBACK_IRI    = 'urn:test:graph:postback:001';
const SPEND_IRI       = 'urn:test:graph:spend:001';
const SPEND2_IRI      = 'urn:test:graph:spend:002';

const SHARED_CLICK_ID    = 'test-click-id-abc123';
const SHARED_CAMPAIGN_ID = 'test-campaign-456';
const SHARED_OFFER_ID    = 'test-offer-789';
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

/** Synthetic Campaign hub IRI minted per distinct campaignId value. */
const CAMPAIGN_HUB_IRI = `${LeadographyIris.CampaignClass}:${SHARED_CAMPAIGN_ID}`;
/** Synthetic Offer dimension-hub IRI minted per distinct offerId value. */
const OFFER_DIMENSION_CLASS = 'urn:leadography:dimension:offer';
const OFFER_HUB_IRI         = `${OFFER_DIMENSION_CLASS}:${SHARED_OFFER_ID}`;

/** Minimal valid ISO 8601 timestamp satisfying the TemporalBlock.occurredAt required field. */
const FIXTURE_OCCURRED_AT = '2024-01-15T12:00:00Z';

// ── Shared reified fixture (500-record bundle) ────────────────────────────────

type GraphStoreType = Awaited<ReturnType<typeof runIngest>>['graphStore'];

interface ReifiedFixtureType {
  'graphStore': GraphStoreType;
}

function graphQueryHandle(
  msg: Parameters<typeof GraphQuery.handle>[0],
  graphStore: Parameters<typeof GraphQuery.handle>[1]
): ReturnType<typeof GraphQuery.handle> {
  return GraphQuery.handle(msg, graphStore, UNFILTERED_GRAPH_RECORDS);
}

const reifiedFixture: Promise<ReifiedFixtureType> = (async () => {
  const bundle = await Generators.generateBundle({ 'options': { 'count': 500, 'seed': 1337 } });
  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId':     `${exp.platform}-test`,
    'fileName':   exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType':   exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes':  exp.bytes.byteLength,
    'source':     new Blob([bytesBlobPart(exp.bytes)]),
    'uploadedAt': Date.now()
  }));

  const services = Services.build();
  const { graphStore, sampleRecords } = await runIngest({
    'graph':    false,
    'services': services,
    'sources':  sources
  });
  await ReifyStage.run({
    'batchSize':  500,
    'onProgress': () => {},
    'records':    sampleRecords,
    'services':   services
  });

  return { 'graphStore': graphStore };
})();

// ── Quad-seeding helpers via LeadographyRegistry.toQuads ─────────────────────

/**
 * Add quads produced by `toQuads` into the store. The quads already carry the
 * data-graph IRI (from `graphIri` option), so no `options.graph` override is
 * needed — N3StoreAdapter uses `triple.graph` when set.
 */
async function addEntityQuads(
  graphStore: GraphStoreType,
  quads: QuadInterface[]
): Promise<void> {
  await graphStore.addTriples(quads as unknown as RdfTripleType[]);
}

async function seedClickRecord(graphStore: GraphStoreType): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    ClickEntity.Schema,
    {
      'clickId':     SHARED_CLICK_ID,
      'occurredAt':  FIXTURE_OCCURRED_AT,
      'platform':    'google',
      'recordType':  'click_fact'
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': CLICK_IRI }
  );
  await addEntityQuads(graphStore, quads);
}

async function seedLeadRecord(graphStore: GraphStoreType): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    LeadEntity.Schema,
    {
      'email':      'test@example.com',
      'occurredAt': FIXTURE_OCCURRED_AT,
      'recordType': 'lead_fact'
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': LEAD_IRI }
  );
  await addEntityQuads(graphStore, quads);
}

async function seedPostbackRecord(graphStore: GraphStoreType): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    PostbackEntity.Schema,
    {
      'clickId':       SHARED_CLICK_ID,
      'occurredAt':    FIXTURE_OCCURRED_AT,
      'payout':        0,
      'recordType':    'postback_fact',
      'transactionId': 'txn-999'
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': POSTBACK_IRI }
  );
  await addEntityQuads(graphStore, quads);
}

async function seedSpendRecord(graphStore: GraphStoreType): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    SpendEntity.Schema,
    {
      'campaignId': SHARED_CAMPAIGN_ID,
      'occurredAt': FIXTURE_OCCURRED_AT,
      'recordType': 'spend_fact',
      'spend':      0
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': SPEND_IRI }
  );
  await addEntityQuads(graphStore, quads);
}

/** A second spend record carrying the SAME campaignId — converges on one hub. */
async function seedSpend2Record(graphStore: GraphStoreType): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    SpendEntity.Schema,
    {
      'campaignId': SHARED_CAMPAIGN_ID,
      'occurredAt': FIXTURE_OCCURRED_AT,
      'recordType': 'spend_fact',
      'spend':      0
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': SPEND2_IRI }
  );
  await addEntityQuads(graphStore, quads);
}

/** A spend record carrying an offerId — feeds the Offer dimension hub. */
async function seedOfferSpendRecord(graphStore: GraphStoreType, iri: string): Promise<void> {
  const quads = LeadographyRegistry.toQuads(
    SpendEntity.Schema,
    {
      'occurredAt': FIXTURE_OCCURRED_AT,
      'offerId':    SHARED_OFFER_ID,
      'recordType': 'spend_fact',
      'spend':      0
    },
    { 'graphIri': LeadographyIris.dataGraph, 'iriFor': iri }
  );
  await addEntityQuads(graphStore, quads);
}

// ═══════════════════════════════════════════════════════════════════════════════
// T1 — Identity cluster: click + lead via owl:sameAs
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T1 identity cluster (click ↔ lead via owl:sameAs)', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedClickRecord(svc.graphStore);
    await seedLeadRecord(svc.graphStore);
    await svc.graphStore.addTriples(
      [{ 'object': nn(LEAD_IRI), 'predicate': nn(OWL_SAME_AS), 'subject': nn(CLICK_IRI) }],
      { 'graph': LeadographyIris.identityGraph }
    );
  })();

  const msg: Protocol.GraphQueryMsgType = {
    ...DEFAULT_GRAPH_DRILLDOWN,
    'depth':     1,
    'entityIri': CLICK_IRI,
    'queryId':   'test-t1',
    'type':      'graph:query'
  };

  it('depth-1 BFS returns both click and lead nodes', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(CLICK_IRI), 'click root must be present');
    assert.ok(iris.has(LEAD_IRI),  'coref lead must be reachable at depth 1');
  });

  it('click node carries class urn:leadography:entity:click', async () => {
    await seeded;
    const subgraph  = await graphQueryHandle(msg, svc.graphStore);
    const clickNode = subgraph.nodes.find((n) => n.iri === CLICK_IRI);
    assert.ok(clickNode !== undefined, 'click node must be in result');
    assert.equal(clickNode.class, LeadographyIris.ClickClass);
  });

  it('click node label equals the clickId value', async () => {
    await seeded;
    const subgraph  = await graphQueryHandle(msg, svc.graphStore);
    const clickNode = subgraph.nodes.find((n) => n.iri === CLICK_IRI);
    assert.ok(clickNode !== undefined);
    assert.equal(clickNode.label, SHARED_CLICK_ID);
  });

  it('lead node carries class urn:leadography:entity:lead', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const leadNode = subgraph.nodes.find((n) => n.iri === LEAD_IRI);
    assert.ok(leadNode !== undefined, 'lead node must be in result');
    assert.equal(leadNode.class, LeadographyIris.LeadClass);
  });

  it('lead node label equals the email value', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const leadNode = subgraph.nodes.find((n) => n.iri === LEAD_IRI);
    assert.ok(leadNode !== undefined);
    assert.equal(leadNode.label, 'test@example.com');
  });

  it('identity edge carries predicate owl:sameAs and predicateLabel "identity"', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const edge = subgraph.edges.find(
      (e) => e.predicate === OWL_SAME_AS &&
             ((e.src === CLICK_IRI && e.dst === LEAD_IRI) ||
              (e.src === LEAD_IRI  && e.dst === CLICK_IRI))
    );
    assert.ok(edge !== undefined, 'owl:sameAs edge between click and lead must be present');
    assert.equal(edge.predicateLabel, 'identity');
  });

  it('nodesExplored is at least 2', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    assert.ok(subgraph.nodesExplored >= 2, 'at least 2 nodes explored');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T2 — Provenance chain: postback wasDerivedFrom spend
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T2 provenance chain (postback wasDerivedFrom spend)', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedPostbackRecord(svc.graphStore);
    await seedSpendRecord(svc.graphStore);
    await svc.graphStore.addTriples(
      [{ 'object': nn(SPEND_IRI), 'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(POSTBACK_IRI) }],
      { 'graph': LeadographyIris.provenanceGraph }
    );
  })();

  const msg: Protocol.GraphQueryMsgType = {
    ...DEFAULT_GRAPH_DRILLDOWN,
    'depth':     1,
    'entityIri': POSTBACK_IRI,
    'queryId':   'test-t2',
    'type':      'graph:query'
  };

  it('depth-1 BFS from postback reaches spend via provenance', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(POSTBACK_IRI), 'postback root must be present');
    assert.ok(iris.has(SPEND_IRI),    'spend ancestor must be reachable at depth 1');
  });

  it('postback node carries class urn:leadography:entity:postback', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const pbNode   = subgraph.nodes.find((n) => n.iri === POSTBACK_IRI);
    assert.ok(pbNode !== undefined);
    assert.equal(pbNode.class, LeadographyIris.PostbackClass);
  });

  it('postback node label equals transactionId value', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const pbNode   = subgraph.nodes.find((n) => n.iri === POSTBACK_IRI);
    assert.ok(pbNode !== undefined);
    assert.equal(pbNode.label, 'txn-999');
  });

  it('spend node carries class urn:leadography:entity:spend', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const spNode   = subgraph.nodes.find((n) => n.iri === SPEND_IRI);
    assert.ok(spNode !== undefined);
    assert.equal(spNode.class, LeadographyIris.SpendClass);
  });

  it('spend node label equals campaignId value', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const spNode   = subgraph.nodes.find((n) => n.iri === SPEND_IRI);
    assert.ok(spNode !== undefined);
    assert.equal(spNode.label, SHARED_CAMPAIGN_ID);
  });

  it('provenance edge carries predicate prov:wasDerivedFrom and predicateLabel "derivedFrom"', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const edge = subgraph.edges.find(
      (e) => e.predicate === PROV_WAS_DERIVED_FROM &&
             ((e.src === POSTBACK_IRI && e.dst === SPEND_IRI) ||
              (e.src === SPEND_IRI    && e.dst === POSTBACK_IRI))
    );
    assert.ok(edge !== undefined, 'wasDerivedFrom edge must be present');
    assert.equal(edge.predicateLabel, 'derivedFrom');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T3 — Identity join-key stays DIRECT: click + postback share clickId
//
// clickId is a low-fan-out identity key: the two records link DIRECTLY,
// record↔record, with NO intermediary hub node.
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T3 identity join-key (click ↔ postback DIRECT via shared clickId)', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedClickRecord(svc.graphStore);
    await seedPostbackRecord(svc.graphStore);
  })();

  const msg: Protocol.GraphQueryMsgType = {
    ...DEFAULT_GRAPH_DRILLDOWN,
    'depth':     1,
    'entityIri': CLICK_IRI,
    'queryId':   'test-t3',
    'type':      'graph:query'
  };

  it('depth-1 BFS from click discovers postback via shared clickId', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(CLICK_IRI),    'click root must be present');
    assert.ok(iris.has(POSTBACK_IRI), 'postback must be reachable at depth 1 via shared clickId');
  });

  it('join-key edge is DIRECT click→postback with predicate clickIdPred and predicateLabel "click"', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const edge = subgraph.edges.find(
      (e) => e.predicate === LeadographyIris.clickIdPred &&
             ((e.src === CLICK_IRI && e.dst === POSTBACK_IRI) ||
              (e.src === POSTBACK_IRI && e.dst === CLICK_IRI))
    );
    assert.ok(edge !== undefined, 'clickId join edge must be present');
    assert.equal(edge.predicateLabel, 'click');
  });

  it('no synthetic hub node is created for an identity join-key', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const hubNode = subgraph.nodes.find(
      (n) => n.iri.startsWith(`${LeadographyIris.CampaignClass}:`) ||
             n.iri.startsWith(`${OFFER_DIMENSION_CLASS}:`)
    );
    assert.equal(hubNode, undefined, 'identity join-keys must not synthesize a hub node');
  });

  it('postback node carries class urn:leadography:entity:postback when reached via join-key', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(msg, svc.graphStore);
    const pbNode   = subgraph.nodes.find((n) => n.iri === POSTBACK_IRI);
    assert.ok(pbNode !== undefined);
    assert.equal(pbNode.class, LeadographyIris.PostbackClass);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T3H — Dimension join-key is HUB-AND-SPOKE: two spends sharing a campaignId
//
// campaignId is a high-fan-out dimension: the two records converge on ONE
// synthesized Campaign hub node. There is NO direct record↔record edge; the
// only path between them is record → campaign-hub → other-record (depth 2).
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T3H campaign hub-and-spoke (spend + spend2 share campaignId)', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedSpendRecord(svc.graphStore);
    await seedSpend2Record(svc.graphStore);
  })();

  it('depth-1 from spend reaches the campaign hub but NOT the other spend', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-d1', 'type': 'graph:query' },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(SPEND_IRI),         'spend root present');
    assert.ok(iris.has(CAMPAIGN_HUB_IRI),  'campaign hub reachable at depth 1');
    assert.ok(!iris.has(SPEND2_IRI),       'the OTHER spend must NOT be at depth 1 (only via the hub at depth 2)');
  });

  it('depth-2 from spend: both spends converge on ONE campaign hub node', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 2, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-d2', 'type': 'graph:query' },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(SPEND_IRI),        'spend A present');
    assert.ok(iris.has(SPEND2_IRI),       'spend B reachable at depth 2 through the hub');
    assert.ok(iris.has(CAMPAIGN_HUB_IRI), 'exactly the campaign hub bridges them');
    const hubCount = subgraph.nodes.filter((n) => n.iri === CAMPAIGN_HUB_IRI).length;
    assert.equal(hubCount, 1, 'only ONE hub node for the shared campaignId');
  });

  it('campaign hub node carries class CampaignClass, label=campaignId, recordType campaign_fact', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-node', 'type': 'graph:query' },
      svc.graphStore
    );
    const hub = subgraph.nodes.find((n) => n.iri === CAMPAIGN_HUB_IRI);
    assert.ok(hub !== undefined, 'campaign hub node must be present');
    assert.equal(hub.class, LeadographyIris.CampaignClass);
    assert.equal(hub.label, SHARED_CAMPAIGN_ID);
    assert.equal(hub.recordType, 'campaign_fact');
  });

  it('spend → hub edge carries predicateLabel "campaign"', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-edge', 'type': 'graph:query' },
      svc.graphStore
    );
    const edge = subgraph.edges.find((e) => e.src === SPEND_IRI && e.dst === CAMPAIGN_HUB_IRI);
    assert.ok(edge !== undefined, 'spend → campaign-hub edge must exist');
    assert.equal(edge.predicateLabel, 'campaign');
    assert.equal(edge.predicate, LeadographyIris.campaignIdPred);
  });

  it('hub → other-spend spoke edge exists at depth 2', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 2, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-spoke', 'type': 'graph:query' },
      svc.graphStore
    );
    const spoke = subgraph.edges.find((e) => e.src === CAMPAIGN_HUB_IRI && e.dst === SPEND2_IRI);
    assert.ok(spoke !== undefined, 'hub → spend2 spoke edge must exist');
    assert.equal(spoke.predicateLabel, 'campaign');
  });

  it('there is NO direct spend↔spend edge (dimension keys never link records)', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 2, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-nodirect', 'type': 'graph:query' },
      svc.graphStore
    );
    const direct = subgraph.edges.find(
      (e) => (e.src === SPEND_IRI  && e.dst === SPEND2_IRI) ||
             (e.src === SPEND2_IRI && e.dst === SPEND_IRI)
    );
    assert.equal(direct, undefined, 'records sharing a campaignId must NOT be directly connected');
  });

  it('traversal path spend → campaign-hub → other-spend is present at depth 2', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 2, 'entityIri': SPEND_IRI, 'queryId': 'test-t3h-path', 'type': 'graph:query' },
      svc.graphStore
    );
    const legIn  = subgraph.edges.some((e) => e.src === SPEND_IRI && e.dst === CAMPAIGN_HUB_IRI);
    const legOut = subgraph.edges.some((e) => e.src === CAMPAIGN_HUB_IRI && e.dst === SPEND2_IRI);
    assert.ok(legIn && legOut, 'both legs of spend → hub → other-spend must be present');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T3O — Offer dimension hub: spend with offerId converges on an Offer hub
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T3O offer dimension hub (spend → offer-hub)', () => {
  const svc    = Services.build();
  const seeded = seedOfferSpendRecord(svc.graphStore, SPEND_IRI);

  it('depth-1 from spend reaches the offer dimension hub', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3o', 'type': 'graph:query' },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(OFFER_HUB_IRI), 'offer hub reachable at depth 1');
  });

  it('offer hub node carries the offer dimension class and label=offerId, no recordType', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3o-node', 'type': 'graph:query' },
      svc.graphStore
    );
    const hub = subgraph.nodes.find((n) => n.iri === OFFER_HUB_IRI);
    assert.ok(hub !== undefined, 'offer hub node must be present');
    assert.equal(hub.class, OFFER_DIMENSION_CLASS);
    assert.equal(hub.label, SHARED_OFFER_ID);
    assert.equal(hub.recordType, undefined);
  });

  it('spend → offer-hub edge carries predicateLabel "offer"', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': SPEND_IRI, 'queryId': 'test-t3o-edge', 'type': 'graph:query' },
      svc.graphStore
    );
    const edge = subgraph.edges.find((e) => e.src === SPEND_IRI && e.dst === OFFER_HUB_IRI);
    assert.ok(edge !== undefined, 'spend → offer-hub edge must exist');
    assert.equal(edge.predicateLabel, 'offer');
    assert.equal(edge.predicate, LeadographyIris.offerIdPred);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T4 — Edge filter: exclude owl:sameAs prunes identity edges
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T4 edgeFilter.excludePredicates prunes identity edges', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedClickRecord(svc.graphStore);
    await seedLeadRecord(svc.graphStore);
    await svc.graphStore.addTriples(
      [{ 'object': nn(LEAD_IRI), 'predicate': nn(OWL_SAME_AS), 'subject': nn(CLICK_IRI) }],
      { 'graph': LeadographyIris.identityGraph }
    );
  })();

  it('BFS with excludePredicates=[owl:sameAs] does not reach the coref lead', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      {
        'depth':      1,
        'edgeFilter': { 'excludePredicates': [OWL_SAME_AS] },
        'entityIri':  CLICK_IRI,
        'queryId':    'test-t4',
        'type':       'graph:query'
      },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(!iris.has(LEAD_IRI), 'lead must NOT be present when owl:sameAs is excluded');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T5 — Depth=2 multi-hop: click → postback (clickId join) → spend (provenance)
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T5 depth=2 traversal (click → postback → spend)', () => {
  const svc    = Services.build();
  const seeded = (async () => {
    await seedClickRecord(svc.graphStore);
    await seedPostbackRecord(svc.graphStore);
    await seedSpendRecord(svc.graphStore);
    await svc.graphStore.addTriples(
      [{ 'object': nn(SPEND_IRI), 'predicate': nn(PROV_WAS_DERIVED_FROM), 'subject': nn(POSTBACK_IRI) }],
      { 'graph': LeadographyIris.provenanceGraph }
    );
  })();

  it('depth=2 from click reaches spend via postback intermediate', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 2, 'entityIri': CLICK_IRI, 'queryId': 'test-t5', 'type': 'graph:query' },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(CLICK_IRI),    'click root present at depth 0');
    assert.ok(iris.has(POSTBACK_IRI), 'postback present at depth 1');
    assert.ok(iris.has(SPEND_IRI),    'spend present at depth 2');
  });

  it('depth=1 from click does NOT reach spend (only postback via join-key)', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 1, 'entityIri': CLICK_IRI, 'queryId': 'test-t5b', 'type': 'graph:query' },
      svc.graphStore
    );
    const iris = new Set(subgraph.nodes.map((n) => n.iri));
    assert.ok(iris.has(POSTBACK_IRI),  'postback must be at depth 1');
    assert.ok(!iris.has(SPEND_IRI),    'spend must NOT be at depth 1 from click only');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T6 — Depth=0: root only
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T6 depth=0 returns only the root node', () => {
  const svc    = Services.build();
  const seeded = seedClickRecord(svc.graphStore);

  it('depth=0 yields exactly one node (the root) with no edges', async () => {
    await seeded;
    const subgraph = await graphQueryHandle(
      { 'depth': 0, 'entityIri': CLICK_IRI, 'queryId': 'test-t6', 'type': 'graph:query' },
      svc.graphStore
    );
    assert.equal(subgraph.nodes.length, 1,         'exactly one node at depth 0');
    assert.equal(subgraph.edges.length, 0,         'no edges at depth 0');
    assert.equal(subgraph.nodes[0]!.iri, CLICK_IRI, 'root IRI matches');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T7 — Unknown entity: no quads → class:unknown, no throw
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T7 entity with no data-graph quads gets class:unknown', () => {
  it('unknown entity returns class:unknown without throwing', async () => {
    const subgraph = await graphQueryHandle(
      {
        'depth':     0,
        'entityIri': 'urn:test:graph:nonexistent:xyz',
        'queryId':   'test-t7',
        'type':      'graph:query'
      },
      Services.build().graphStore
    );
    assert.equal(subgraph.nodes.length, 1);
    assert.equal(subgraph.nodes[0]!.class, 'unknown');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T8 — Real reified graph: no crash on unknown entity in live bundle store
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T8 real reified graph, nonexistent entity returns empty subgraph', () => {
  it('returns well-formed subgraph without throwing on a real reified store', async () => {
    const { graphStore } = await reifiedFixture;
    const subgraph = await graphQueryHandle(
      {
        'depth':     1,
        'entityIri': 'urn:leadography:nonexistent:entity:test',
        'queryId':   'test-t8',
        'type':      'graph:query'
      },
      graphStore
    );
    assert.ok(Array.isArray(subgraph.nodes), 'nodes must be an array');
    assert.ok(Array.isArray(subgraph.edges), 'edges must be an array');
    assert.equal(subgraph.nodes.length, 1,   'only root returned for unknown entity');
    assert.equal(subgraph.edges.length, 0,   'no edges for unknown entity');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// T9 — Scoped full-graph query returns nodes proportional to the scoped record
// count through the REAL worker pipeline (reify → graph:query), not just a
// handful. Regression test for a bug where a scoped graph:query recomputed
// each record's IRI via a guessed sourceFileId/sourceRowNumber fallback that
// never matched the IRI ReifyStage actually minted, so `allowedRecordIris`
// held IRIs that didn't exist in the graph store and nearly every record was
// silently dropped from the returned subgraph.
// ═══════════════════════════════════════════════════════════════════════════════

describe('GraphQuery — T9 pocket-scoped graph:query through the real worker pipeline', () => {
  it('returns node count proportional to the scoped pocket\'s record count, not a handful', async () => {
    const transport = await buildInProcessTransport();
    await sendClear(transport);

    const pockets = await ingestBundleWithPockets(transport, { 'count': 200, 'seed': 424242 });
    const scoredPocket = pockets
      .filter((p) => { return p.count >= 5; })
      .sort((a, b) => { return b.count - a.count; })[0];
    assert.ok(scoredPocket !== undefined, 'test needs at least one pocket with >= 5 records');

    const queryClient = buildQueryClient(transport);
    const result = await queryClient.graph({
      'depth':           1,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'entityIri':       GraphQuery.FULL_GRAPH_SENTINEL,
      'scope':           { 'kind': 'pocket', 'pocketId': scoredPocket.pocketId }
    }, 30_000);

    // Every scoped record becomes its own node at minimum (plus shared
    // campaign/offer hub nodes on top) — node count must not collapse to a
    // small constant regardless of how many records are actually in scope.
    assert.ok(
      result.subgraph.nodes.length >= scoredPocket.count * 0.8,
      `expected at least 80% of the pocket's ${String(scoredPocket.count)} records to appear as ` +
      `graph nodes, got ${String(result.subgraph.nodes.length)} nodes total — IRI recomputation for ` +
      'the scoped filter likely diverged from the IRI ReifyStage actually minted'
    );
  });
});
