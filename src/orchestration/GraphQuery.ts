/**
 * GraphQuery — BFS typed-subgraph handler for the `graph:query` worker message.
 *
 * Traverses the reified RDF graph from a root entity IRI up to `depth` hops
 * (capped at 3) over four edge classes with two distinct join topologies:
 *
 *   Identity   — `owl:sameAs` in `…:graph:identity` (symmetric, both directions).
 *   Provenance — `prov:wasDerivedFrom` in `…:graph:provenance` (both directions).
 *   Identity join-keys — DIRECT record↔record edges for genuinely low-fan-out
 *                identifiers: clickId (click↔postback), transactionId
 *                (postback↔spend), leadId (lead↔postback), and platform click
 *                ids gclid/fbclid/ttclid/msclkid (click↔lead). Two records
 *                sharing the value are linked directly.
 *   Dimension join-keys — HUB-AND-SPOKE for high-fan-out dimensions. campaignId
 *                and offerId do NOT create record↔record edges. Instead each
 *                distinct value synthesizes ONE hub node; every record carrying
 *                that value links to the hub. The traversal path
 *                `spend → campaign-hub ← postback` is the value: two records that
 *                share a campaignId connect through one Campaign node, never
 *                directly. Hub nodes are synthetic (not in the data graph):
 *                  campaignId → `urn:leadography:entity:campaign:{value}`
 *                               (class CampaignClass, recordType campaign_fact).
 *                  offerId    → `urn:leadography:dimension:offer:{value}`
 *                               (class `urn:leadography:dimension:offer`).
 *                Generators emit no campaign_fact rows, so the hub is the only
 *                Campaign representation in the graph.
 *
 * For each visited data-graph subject, quads are fetched from `…:graph:data` and
 * decoded via `EntitySchemaByType` + `LeadographyRegistry.fromQuads`. The
 * `recordType` predicate is the fast class discriminator. Nodes that cannot
 * decode cleanly are returned as `class: 'unknown'` rather than dropped. Hub
 * nodes are recognized by IRI prefix and returned synthetically without a
 * data-graph query.
 *
 * Label strategy (§5a):
 *   click    → clickId value
 *   lead     → email | phone | leadId (first non-null)
 *   postback → transactionId value
 *   spend    → campaignId value
 *   campaign → campaignId value
 *   hub      → the dimension value (campaignId / offerId)
 *   else     → last `:` segment of the IRI
 *
 * @module
 */

import { DataFactory } from 'n3';
import type { Quad_Object } from '@rdfjs/types';

import type { Protocol } from '../app/worker/protocol.js';
import type { GraphStoreAdapterInterface } from '../graph/types/GraphStoreAdapterInterface.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';
import { GraphNodeCodec } from './GraphNodeCodec.js';
import { GraphTopology } from './GraphTopology.js';
import type { DiscoveredEdgeType, GraphRecordFilterType, HubSpecType } from './GraphTopology.js';

// ── IRI constants ─────────────────────────────────────────────────────────────

const OWL_SAME_AS           = `${LeadographyIris.OWL}sameAs` as const;
const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;

/** Dimension class IRI for the synthesized offer hub. */
const OFFER_DIMENSION_CLASS = 'urn:leadography:dimension:offer' as const;

const DIMENSION_HUBS: readonly HubSpecType[] = [
  {
    'classIri':       LeadographyIris.CampaignClass,
    'iriPrefix':      `${LeadographyIris.CampaignClass}:`,
    'predicate':      LeadographyIris.campaignIdPred,
    'predicateLabel': 'campaign',
    'recordType':     'campaign_fact'
  },
  {
    'classIri':       OFFER_DIMENSION_CLASS,
    'iriPrefix':      `${OFFER_DIMENSION_CLASS}:`,
    'predicate':      LeadographyIris.offerIdPred,
    'predicateLabel': 'offer'
  }
];

const DIMENSION_HUB_BY_PREDICATE: ReadonlyMap<string, HubSpecType> = new Map(
  DIMENSION_HUBS.map((spec) => {return [spec.predicate, spec];})
);

// ── Identity join-key predicate set (low-fan-out → DIRECT record↔record) ───────

const IDENTITY_KEY_PREDICATES: ReadonlySet<string> = new Set([
  LeadographyIris.clickIdPred,
  LeadographyIris.fbclidPred,
  LeadographyIris.gclidPred,
  LeadographyIris.leadIdPred,
  LeadographyIris.msclkidPred,
  LeadographyIris.transactionIdPred,
  LeadographyIris.ttclidPred
]);

// ── recordType → ontology class IRI dispatch map ──────────────────────────────

type GraphQueryRequestType = Omit<Protocol.GraphQueryMsgType, 'drilldownConfig' | 'scope'> & Partial<Pick<Protocol.GraphQueryMsgType, 'drilldownConfig' | 'scope'>>;

/**
 * Sentinel `entityIri` value requesting a full-fidelity load: every
 * individual record (Click/Lead/Postback/Quality/Spend/Campaign fact) plus
 * their identity/provenance/dimension-hub edges, not a seeded BFS. No
 * protocol change needed — `worker.ts`'s `graph:query` handler is a thin
 * pass-through to `GraphQuery.handle`, so this is recognized entirely here.
 */
const FULL_GRAPH_SENTINEL = 'urn:leadography:graph:full-load' as const;

/** Concurrency batch size for `_handleFull`'s per-record neighbor-discovery and decode passes. */
const FULL_LOAD_BATCH_SIZE = 200;
/** Concurrency batch size for BFS frontier expansion in `handle()`. */
const BFS_BATCH_SIZE = 128;

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Typed subgraph BFS handler.
 *
 * `handle(msg, graphStore)` — executes BFS from `msg.entityIri`, respects
 * `msg.depth`, `msg.limit`, `msg.edgeFilter`, and `msg.nodeTypeFilter`, then
 * decodes each visited node into an ontology-classed, labeled `GraphNodeType`.
 * Dimension join-keys route through synthetic hub nodes; identity join-keys
 * stay direct record↔record edges. Neither `depth` nor `limit` is silently
 * capped — full-fidelity graph exploration is the product target (F-M-4); a
 * caller that wants a bounded query (e.g. a focused click-to-expand) passes
 * its own `depth`/`limit` explicitly.
 *
 * `msg.entityIri === FULL_GRAPH_SENTINEL` routes to `_handleFull`: every
 * individual record in the graph, decoded and edge-connected in one pass,
 * independent of any seed's reachability.
 */
export class GraphQuery {

  /** Sentinel `entityIri` requesting a full-fidelity load (see module doc). */
  static readonly FULL_GRAPH_SENTINEL = FULL_GRAPH_SENTINEL;

  /**
   * Execute the graph:query BFS and return the typed subgraph.
   *
   * Every emitted edge references a node that is present in the returned node
   * set. `depth`/`limit` are honored exactly as given (no default cap) — a
   * bound is only ever applied when the caller supplies one. On decode
   * failure a data-graph node is recorded with `class: 'unknown'`, never
   * silently dropped.
  */
  static async handle(
    msg: GraphQueryRequestType,
    graphStore: GraphStoreAdapterInterface,
    recordFilter: GraphRecordFilterType,
    onProgress?: (subgraph: Protocol.GraphSubgraphType) => void
  ): Promise<Protocol.GraphSubgraphType> {
    if (msg.entityIri === FULL_GRAPH_SENTINEL) {
      return await GraphQuery._handleFull(graphStore, msg.edgeFilter, msg.nodeTypeFilter, recordFilter, onProgress);
    }

    if (GraphTopology.matchHub(msg.entityIri) === null && !GraphTopology.recordAllowed(msg.entityIri, recordFilter)) {
      return {
        'depth': msg.depth,
        'edges': [],
        'nodes': [],
        'nodesExplored': 0
      };
    }

    const depth      = msg.depth;
    const limit      = msg.limit ?? Number.POSITIVE_INFINITY;
    const edgeFilter = msg.edgeFilter;
    const typeFilter = msg.nodeTypeFilter !== undefined
      ? new Set(msg.nodeTypeFilter)
      : null;

    // ── BFS state ─────────────────────────────────────────────────────────────
    const visited  = new Set<string>();
    const edges: Protocol.GraphEdgeType[] = [];
    const edgeKeys = new Set<string>(); // dedup key "src|dst|pred"

    let frontier: string[] = [msg.entityIri];
    visited.add(msg.entityIri);

    for (let hop = 0; hop < depth && frontier.length > 0 && visited.size < limit; hop++) {
      const nextFrontier: string[] = [];

      for (let i = 0; i < frontier.length; i += BFS_BATCH_SIZE) {
        const batch = frontier.slice(i, i + BFS_BATCH_SIZE);
        const discoveredBySrc = await Promise.all(
          batch.map((src) => GraphQuery._findNeighbors(src, graphStore, edgeFilter))
        );

        for (const discovered of discoveredBySrc) {
          for (const edge of discovered) {
            if (!GraphTopology.edgeWithinRecordFilter(edge, recordFilter)) { continue; }
            // Bound the graph by `limit`: only admit a new neighbor when there is
            // budget. Edges to already-visited nodes are always recorded; edges to
            // unvisited nodes are dropped once the budget is exhausted so we never
            // reference a node absent from the result.
            if (!visited.has(edge.dst)) {
              if (visited.size >= limit) { continue; }
              visited.add(edge.dst);
              nextFrontier.push(edge.dst);
            }

            const edgeKey = `${edge.src}|${edge.dst}|${edge.predicate}`;
            if (!edgeKeys.has(edgeKey)) {
              edgeKeys.add(edgeKey);
              edges.push({
                'dst':            edge.dst,
                'predicate':      edge.predicate,
                'predicateLabel': GraphTopology.predicateLabel(edge.predicate),
                'src':            edge.src
              });
            }
          }
        }
      }

      frontier = nextFrontier;
    }

    // ── Decode nodes ──────────────────────────────────────────────────────────
    const nodesExplored = visited.size;
    const nodes: Protocol.GraphNodeType[] = [];

    const visitedArray = Array.from(visited);
    for (let i = 0; i < visitedArray.length; i += BFS_BATCH_SIZE) {
      const batch = visitedArray.slice(i, i + BFS_BATCH_SIZE);
      const decodedBatch = await Promise.all(batch.map((iri) => GraphNodeCodec.decode(iri, graphStore, typeFilter)));
      for (const node of decodedBatch) {
        if (node !== null) {
          nodes.push(node);
        }
      }
      if (onProgress !== undefined && decodedBatch.some((node) => node !== null)) {
        onProgress({
          'depth':         depth,
          'edges':         [],
          'nodes':         decodedBatch.filter((node): node is Protocol.GraphNodeType => node !== null),
          'nodesExplored': nodesExplored
        });
      }
    }

    return {
      'depth':         depth,
      'edges':         GraphTopology.edgesWithinReturnedNodes(edges, nodes),
      'nodes':         nodes,
      'nodesExplored': nodesExplored
    };
  }

  /**
   * Full-fidelity load: every individual record (Click/Lead/Postback/Quality/
   * Spend/Campaign fact) in the data graph, decoded and edge-connected in one
   * pass — not a seed-dependent BFS, so records with no shared campaign/offer/
   * identity key still appear (a seeded BFS could never reach them).
   *
   * 1. Enumerate every subject carrying `recordType` — this IS every
   *    individual record, in a single triple-pattern query.
   * 2. Run one neighbor-discovery pass per record (the same identity/
   *    provenance/dimension-hub/identity-key discovery `handle`'s BFS uses)
   *    to pick up synthetic hub nodes (campaign/offer) and every edge. A
   *    second pass from the hubs themselves would be redundant: every record
   *    already contributes its own record→hub edge, so the hub's spokes are
   *    fully covered from the record side.
   * 3. Decode every visited IRI (records and hubs alike) via `_decodeNode`.
   */
  private static async _handleFull(
    graphStore: GraphStoreAdapterInterface,
    edgeFilter: Protocol.GraphQueryMsgType['edgeFilter'],
    nodeTypeFilter: Protocol.GraphQueryMsgType['nodeTypeFilter'],
    recordFilter: GraphRecordFilterType,
    onProgress?: (subgraph: Protocol.GraphSubgraphType) => void
  ): Promise<Protocol.GraphSubgraphType> {
    const dataNode = DataFactory.namedNode(LeadographyIris.dataGraph);
    const recordTypeTriples = await graphStore.getTriples({
      'graph':     dataNode,
      'predicate': DataFactory.namedNode(LeadographyIris.recordTypePred)
    });

    const visited = new Set<string>();
    const knownRecordTypes = new Map<string, string>();
    for (const t of recordTypeTriples.data ?? []) {
      if (t.subject.termType === 'NamedNode' && GraphTopology.recordAllowed(t.subject.value, recordFilter)) {
        visited.add(t.subject.value);
        if (t.object.termType === 'Literal') {
          knownRecordTypes.set(t.subject.value, t.object.value);
        }
      }
    }

    const records = Array.from(visited);
    const edges: Protocol.GraphEdgeType[] = [];
    const edgeKeys = new Set<string>();

    // Each record's neighbor discovery is independent (own graph-store
    // queries, no shared read) — batching in parallel, combined with the
    // TripleIndex the store now maintains, keeps this phase a small fraction
    // of the full-load cost (~25ms of ~5.6s at 4,200 records in profiling;
    // the dominant cost is LeadographyRegistry.fromQuads in the decode phase
    // below, a vendored @studnicky/json-tology call outside this module).
    for (let i = 0; i < records.length; i += FULL_LOAD_BATCH_SIZE) {
      const batch = records.slice(i, i + FULL_LOAD_BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map((src) => {const result = GraphQuery._findNeighbors(src, graphStore, edgeFilter);
          return result;})
      );
      for (const discovered of batchResults) {
        for (const edge of discovered) {
          if (!GraphTopology.edgeWithinRecordFilter(edge, recordFilter)) { continue; }
          visited.add(edge.dst);

          const edgeKey = `${edge.src}|${edge.dst}|${edge.predicate}`;
          if (!edgeKeys.has(edgeKey)) {
            edgeKeys.add(edgeKey);
            edges.push({
              'dst':            edge.dst,
              'predicate':      edge.predicate,
              'predicateLabel': GraphTopology.predicateLabel(edge.predicate),
              'src':            edge.src
            });
          }
        }
      }

    }

    const typeFilter = nodeTypeFilter !== undefined ? new Set(nodeTypeFilter) : null;
    const nodes: Protocol.GraphNodeType[] = [];
    const toDecode = Array.from(visited);
    for (let i = 0; i < toDecode.length; i += FULL_LOAD_BATCH_SIZE) {
      const batch = toDecode.slice(i, i + FULL_LOAD_BATCH_SIZE);
      const decoded = await Promise.all(batch.map((iri) => {
        return GraphNodeCodec.decode(iri, graphStore, typeFilter, knownRecordTypes.get(iri));
      }));
      for (const node of decoded) {
        if (node !== null) {
          nodes.push(node);
        }
      }
      if (onProgress !== undefined && decoded.some((node) => node !== null)) {
        onProgress({
          'depth':         1,
          'edges':         [],
          'nodes':         decoded.filter((node): node is Protocol.GraphNodeType => node !== null),
          'nodesExplored': visited.size
        });
      }
    }

    return {
      'depth':         1,
      'edges':         GraphTopology.edgesWithinReturnedNodes(edges, nodes),
      'nodes':         nodes,
      'nodesExplored': visited.size
    };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Fetch all single-hop neighbors of `src`.
   *
   * When `src` is a synthetic dimension hub, the neighbors are its spokes: every
   * data-graph subject carrying the hub's predicate + value. Otherwise `src` is a
   * data-graph record and neighbors come from identity, provenance, dimension-hub
   * (record → hub), and identity-key (direct record↔record) edges.
   */
  private static async _findNeighbors(
    src: string,
    graphStore: GraphStoreAdapterInterface,
    edgeFilter: Protocol.GraphQueryMsgType['edgeFilter']
  ): Promise<DiscoveredEdgeType[]> {
    const hub = GraphTopology.matchHub(src);
    if (hub !== null) {
      return await GraphQuery._findHubSpokes(src, hub, graphStore, edgeFilter);
    }
    return await GraphQuery._findRecordNeighbors(src, graphStore, edgeFilter);
  }

  /**
   * Expand a dimension hub into its spokes: all data-graph subjects that carry
   * the hub's predicate with the hub's value. Emits hub → subject edges.
   */
  private static async _findHubSpokes(
    hubIri: string,
    hub: HubSpecType,
    graphStore: GraphStoreAdapterInterface,
    edgeFilter: Protocol.GraphQueryMsgType['edgeFilter']
  ): Promise<DiscoveredEdgeType[]> {
    if (!GraphTopology.predicateAllowed(hub.predicate, edgeFilter)) { return []; }

    const value    = hubIri.slice(hub.iriPrefix.length);
    const dataNode = DataFactory.namedNode(LeadographyIris.dataGraph);

    const all = await graphStore.getTriples({
      'graph':     dataNode,
      'object':    DataFactory.literal(value),
      'predicate': DataFactory.namedNode(hub.predicate)
    });

    const results: DiscoveredEdgeType[] = [];
    for (const t of all.data ?? []) {
      if (t.subject.termType !== 'NamedNode') { continue; }
      results.push({ 'dst': t.subject.value, 'predicate': hub.predicate, 'src': hubIri });
    }
    return results;
  }

  /**
   * Fetch identity, provenance, dimension-hub, and identity-key neighbors of a
   * data-graph record subject.
   */
  private static async _findRecordNeighbors(
    src: string,
    graphStore: GraphStoreAdapterInterface,
    edgeFilter: Protocol.GraphQueryMsgType['edgeFilter']
  ): Promise<DiscoveredEdgeType[]> {
    const results: DiscoveredEdgeType[] = [];
    const srcNode = DataFactory.namedNode(src);

    // ── Identity & provenance edges ─────────────────────────────────────────
    const dataNode = DataFactory.namedNode(LeadographyIris.dataGraph);
    const identityNode = DataFactory.namedNode(LeadographyIris.identityGraph);
    const provNode = DataFactory.namedNode(LeadographyIris.provenanceGraph);
    const sameAsPred = DataFactory.namedNode(OWL_SAME_AS);
    const derivedPred = DataFactory.namedNode(PROV_WAS_DERIVED_FROM);

    const [identityFwd, identityBwd, provFwd, provBwd, srcTriplesResult] = await Promise.all([
      GraphTopology.predicateAllowed(OWL_SAME_AS, edgeFilter)
        ? graphStore.getTriples({ 'graph': identityNode, 'predicate': sameAsPred, 'subject': srcNode })
        : Promise.resolve({ 'data': [], 'success': true }),
      GraphTopology.predicateAllowed(OWL_SAME_AS, edgeFilter)
        ? graphStore.getTriples({ 'graph': identityNode, 'object': srcNode, 'predicate': sameAsPred })
        : Promise.resolve({ 'data': [], 'success': true }),
      GraphTopology.predicateAllowed(PROV_WAS_DERIVED_FROM, edgeFilter)
        ? graphStore.getTriples({ 'graph': provNode, 'predicate': derivedPred, 'subject': srcNode })
        : Promise.resolve({ 'data': [], 'success': true }),
      GraphTopology.predicateAllowed(PROV_WAS_DERIVED_FROM, edgeFilter)
        ? graphStore.getTriples({ 'graph': provNode, 'object': srcNode, 'predicate': derivedPred })
        : Promise.resolve({ 'data': [], 'success': true }),
      graphStore.getTriples({ 'graph': dataNode, 'subject': srcNode })
    ]);

    for (const t of identityFwd.data ?? []) {
      if (t.object.termType === 'NamedNode') {
        results.push({ 'dst': t.object.value, 'predicate': OWL_SAME_AS, 'src': src });
      }
    }
    for (const t of identityBwd.data ?? []) {
      if (t.subject.termType === 'NamedNode') {
        results.push({ 'dst': t.subject.value, 'predicate': OWL_SAME_AS, 'src': src });
      }
    }
    for (const t of provFwd.data ?? []) {
      if (t.object.termType === 'NamedNode') {
        results.push({ 'dst': t.object.value, 'predicate': PROV_WAS_DERIVED_FROM, 'src': src });
      }
    }
    for (const t of provBwd.data ?? []) {
      if (t.subject.termType === 'NamedNode') {
        results.push({ 'dst': t.subject.value, 'predicate': PROV_WAS_DERIVED_FROM, 'src': src });
      }
    }

    // ── Join-key edges from the data graph ────────────────────────────────────
    // Fetch src's data-graph triples once; route each join-key predicate to its
    // topology: dimension keys → record→hub; identity keys → record↔record.
    const srcTriples = srcTriplesResult.data ?? [];

    const identitySearches = new Map<string, {
      'predicate': string;
      'object': Quad_Object;
    }>();
    for (const triple of srcTriples) {
      const predIri = triple.predicate.value;

      const hubSpec = DIMENSION_HUB_BY_PREDICATE.get(predIri);
      if (hubSpec !== undefined) {
        if (!GraphTopology.predicateAllowed(predIri, edgeFilter)) { continue; }
        const hubIri = `${hubSpec.iriPrefix}${triple.object.value}`;
        results.push({ 'dst': hubIri, 'predicate': predIri, 'src': src });
        continue;
      }

      if (IDENTITY_KEY_PREDICATES.has(predIri)) {
        if (!GraphTopology.predicateAllowed(predIri, edgeFilter)) { continue; }
        const key = `${predIri}|${triple.object.value}`;
        if (!identitySearches.has(key)) {
          identitySearches.set(key, {
            'object': triple.object,
            'predicate': predIri
          });
        }
      }
    }

    if (identitySearches.size > 0) {
      const sharedResults = await Promise.all(Array.from(identitySearches.values()).map((item) => {
        const predicateNode = DataFactory.namedNode(item.predicate);
        return graphStore.getTriples({
          'graph':     dataNode,
          'object':    item.object,
          'predicate': predicateNode
        }).then((shared) => {
          return { 'shared': shared, 'predicate': item.predicate };
        });
      }));

      for (const { shared, predicate } of sharedResults) {
        for (const s of shared.data ?? []) {
          if (s.subject.termType !== 'NamedNode') { continue; }
          if (s.subject.value === src) { continue; }
          results.push({ 'dst': s.subject.value, 'predicate': predicate, 'src': src });
        }
      }
    }

    return results;
  }

}
