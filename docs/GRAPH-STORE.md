# Leadography — Graph Store Design

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [INGEST-PIPELINE](./INGEST-PIPELINE.md) ·
> [FRONTEND](./FRONTEND.md)). This document plans the graph backend: its
> responsibility split, named-graph layout, store tiers, write/read paths, identity
> joins, persistence, and the inferred/unspoken requirements that shaped it. Named
> symbols (`TieredGraphStore`, `GraphMutex`, `Provenance.activityQuads`, …) are
> verified against the workspace audit in the TRD.

## 1. Responsibility split (the load-bearing decision)

The graph is **not** the map's per-frame data source. Driving a WebGL map by running
SPARQL over in-browser N3 every interaction would be too slow and is unnecessary.
Instead:

- **Hot path — folded aggregates (in-memory).** The ingest DAG's gather step
  (`InsightsFoldGather` pattern) folds each scored record into bounded, O(1)
  `GeoSegmentMetrics` accumulators (geo × daypart × source × device × page × offer).
  These aggregates drive the map, counters, and pockets list directly via the
  reactive store ([FRONTEND](./FRONTEND.md) §4). They are ephemeral and rebuildable.
- **Cold path — the graph (system of record).** `TieredGraphStore` holds the
  canonical record quads, the provenance quads, and the identity edges. It answers
  bounded, on-demand queries: *drilldown*, *evidence for one pocket*, *provenance of
  one field*, *cross-upload joins*. It is never queried in a render loop.

This split is the key inferred requirement (see [GIU-1]) and governs everything below:
aggregates must carry back-references (record/sample IRIs) so a pocket can be expanded
into a graph query for its evidence ([GIU-2]).

## 2. Named-graph layout

Four logical graphs, plus per-upload partitions:

| Graph IRI                                 | Holds                                                      | Written by                    |
| ----------------------------------------- | ---------------------------------------------------------- | ----------------------------- |
| `urn:leadography:graph:tbox`              | The ontology (OWL classes + properties) from `jt.toTbox()` | Once at startup               |
| `urn:leadography:graph:data`              | Canonical record quads (`spend_fact` … `quality_fact`)     | `emit-data-graph` node        |
| `urn:leadography:graph:provenance`        | PROV-O activity quads (provided / derived / inferred)      | `emit-provenance-graph` node  |
| `urn:leadography:graph:identity`          | `owl:sameAs` join edges across records/uploads             | `resolve-join-keys` node      |
| `urn:leadography:graph:upload:<uploadId>` | Per-upload partition of data quads (mirror)                | ingest, for selective removal |

- **[GRAPH-1]** Data and provenance are **separate** graphs ([INGEST-PIPELINE](./INGEST-PIPELINE.md)
  REQ-PROV-2) — independently queryable, never co-mingled.
- **[GRAPH-2]** Per-upload partitioning lets the UI remove or re-run a single upload
  without rebuilding the whole store (`DROP GRAPH urn:leadography:graph:upload:<id>`
  + re-fold). Inferred from the rejected-rows-remap requirement ([GIU-4]).
- **[GRAPH-3]** The TBox graph makes the store self-describing and lets SHACL
  validation (`jt.validateWithShacl`) and cross-platform link-ability work off shared
  predicate IRIs ([INGEST-PIPELINE](./INGEST-PIPELINE.md) REQ-ONT-5).

## 3. Store selection & tiers

- **MVP / demo — `TieredGraphStore.oneTier(log)`**: N3-only, in-process, browser-safe.
  Backed by `@comunica/query-sparql-rdfjs` for SPARQL over the N3 store. This is the
  default the contest ships. Comunica is in active use: `SparqlBuilder` emits UNION +
  property-path queries (`owl:sameAs+`, `prov:wasDerivedFrom+`) consumed by
  `lineageQuery.ts` and insight presets including `cross-surface-activity`. OPTIONAL/
  FILTER/GROUP BY/HAVING are used by insight presets and drilldown.
- **Production — `TieredGraphStore.threeTier(config, log)`**: N3 hot + Oxigraph warm +
  Fuseki cold — **DEFERRED** (post-contest; not yet implemented). Same
  `GraphStoreAdapterInterface` when built.
- **Rejected:** Torreya `TorColdStore` — different dependency lineage
  (`@pokemontology/graph`), would split the `OperationResult` types. Mirror only its
  `fromEnv()` factory pattern for a production composition root.
- **Query builder:** `SparqlBuilder` (ported into `src/graph/sparql/`) provides
  parameterized drilldown/evidence queries; supports UNION, property paths, OPTIONAL,
  FILTER, GROUP BY, HAVING.

## 4. Write path

- **[WRITE-1] Writes happen in the Web Worker.** The ingest DAG runs off the main
  thread ([FRONTEND](./FRONTEND.md) §1); the graph store instance lives in the worker.
  The UI never writes.
- **[WRITE-2] Serialized writes.** Use `GraphMutex` to serialize `addTriples` calls
  across concurrent scatter branches; reads are concurrent and lock-free.
- **[WRITE-3] Targeted graphs.** Each emit node calls
  `addTriples(quads, { graph: <namedGraphIri> })`. Canonical quads → data graph + the
  upload partition; PROV-O quads → provenance graph; `owl:sameAs` → identity graph.
- **[WRITE-4] Deterministic IRIs.** Subject and provenance-activity IRIs are minted by
  hashing stable seed parts (the shortslop `Provenance.Iri.from(...)` SHA-256 pattern).
  No `Date.now()`/random in IRIs ([INGEST-PIPELINE](./INGEST-PIPELINE.md) REQ-ONT-6).
- **[WRITE-5] Provenance is per-field-resolvable.** `Provenance.activityQuads(...)`
  records `activityType`, subject IRI, agent (vendor model / resolver),
  `generatedAtTime`, and a `provenanceKind` annotation per enriched field, so the UI
  can ask "how was *this* coordinate produced?" ([GIU-8]).

## 5. Read / query path

All reads are bounded and on-demand — never in a render loop.

- **[READ-1] Drilldown** — given the active drilldown scope, `Query.drilldownFromRetained`
  filters the retained canonical record ring against the scoped fold buckets, then
  `DrillDown.analyze` discovers fields and `DrillDown.group` builds the grouping tree.
  The payload reports `retainedCount` separately from bucket counters so the UI can
  show an honest retention banner when the full bucket count exceeds retained rows.
  Viewport record LOD uses graph-backed reconstruction separately from drilldown.
- **[READ-2] Evidence** — given a flagged pocket, `sparqlConstruct` its sample records
  + their scores' deterministic inputs (sample size, metric values, threshold crossed)
  for the evidence pane. The aggregate's back-reference IRIs scope the query.
- **[READ-3] Provenance** — given a record/field, `sparqlSelect` the provenance graph
  for its activity (provided / derived / inferred + agent + time), driving the UI
  badges and data-gap warnings.
- **[READ-4] Joins** — given a record, follow `owl:sameAs` in the identity graph to its
  linked spend/click/lead/postback across uploads.
- **[READ-5] Hydration** — `serializeHotToNQuads()` snapshots the store for persistence
  (§7); `coldLoadNamedGraph` / `loadNQuads` rehydrates.

## 6. Identity & cross-upload joins

- **[ID-1] Primary identity is deterministic — no edge.** A record's IRI is a
  structural hash of its `required` fields ([INGEST-PIPELINE](./INGEST-PIPELINE.md)
  REQ-ONT-6: `Hash64` (`src/graph/Hash64.ts`, BigInt FNV-1a 64-bit) via `IriMint` and
  the semantic hashers + json-tology `Skolemize`). Records from any vendor that share the
  canonical join keys (`transaction_id` / `click_id` / `gclid` / `subid` / `lead_id` /
  `offer_id` / `campaign`) mint the **same IRI** and coincide on the same graph node.
  Identity conflicts are impossible by construction, and most joins need no `owl:sameAs`
  edge at all.
- **[ID-2] Secondary identity is a vector edge with confidence.** Entities that *should*
  link but share no key (campaign / offer / advertiser aliases) are resolved with the
  ported shortslop stack: `EntityCandidateIndex` (cosine over the §8a vector index)
  proposes candidates, `Correlation.assert` writes a **reified** `owl:sameAs` RDF-star
  edge carrying confidence / reliability / matchStrategy. `CorefConfig` bands: auto ≥
  0.97; ambiguous [0.80, 0.97) → a `DecisionNode` LLM disambiguation; below → no link.
- **[ID-3] Incremental & provenanced.** The identity graph grows monotonically — a new
  postback's hash collides with the click/lead already present. Every secondary
  `owl:sameAs` edge is emitted to the provenance graph with its strategy + confidence,
  surfaced in the UI; an inferred link is never silently equal to a deterministic one.
- **[ID-4] No invented identity.** When neither a shared-key hash nor a confident vector
  match resolves, records stay unlinked rather than guessed-merged
  ([INGEST-PIPELINE](./INGEST-PIPELINE.md) P4).

## 7. Persistence & session

- **[PERSIST-1] Browser snapshot store.** `PersistenceStore` persists the fold,
  graph N-Quads snapshot, vector index, and keyword index in IndexedDB, with an
  in-memory fallback for headless or unavailable IndexedDB environments. Snapshots
  expire after 24 hours.
- **[PERSIST-2] Hydrate on boot.** The worker hydrates persisted pockets, graph,
  vectors, and keyword state on startup so a reload can restore the current session
  without a re-upload.
- **[PERSIST-3] Checkpoint resume.** `MemoryCheckpointStore` backs session-scoped DAG
  checkpoint/resume.
- **[PERSIST-4] Clear wipes persisted state.** The app's clear path wipes fold,
  graph, vector, and keyword state so stale data does not survive a user reset.

## 8. Scale ceiling

- oneTier N3 + Comunica in-browser comfortably handles demo scale (~10k–100k canonical
  records). The map stays fast at any scale because it reads folded aggregates, not the
  graph; only bounded pocket-scoped queries hit N3.
- Beyond that, or for multi-session/multi-user, switch to `threeTier` (Oxigraph warm +
  Fuseki cold) — a config swap behind the same adapter interface. This is the
  post-contest path, not the demo.
- A server-backed deployment also moves raw exports to object storage, runs ingest DAGs
  in durable queues, materializes pocket cubes, and precomputes geospatial tiles. That
  is the performance path for intelligence-scale datasets where the browser should read
  indexed deltas instead of doing all graph, vector, and aggregation work itself.

## 8a. Semantic / vector layer (embeddings)

A **vector index** sits alongside the named graphs — the third store in the triangle:
the graph holds relations + provenance, the fold aggregates hold the hot map data, and
the vector index holds embeddings for natural-language retrieval
([INGEST-PIPELINE](./INGEST-PIPELINE.md) §8b).

- **[VEC-1] What is embedded.** Each settled canonical record and each reified entity
  (§6), via a deterministic `embeddingText` rendering. Upserted as
  `{ id, vector, embeddingText, back-ref IRIs }`.
- **[VEC-2] Store choice.** Browser default: `InMemoryVecStore` — `Float32Array` +
  brute-force cosine kNN, dependency-free and fine at 10k–100k vectors; embeddings
  persisted by the IndexedDB snapshot layer. Headless/Node-scale option: `SqliteVecStore`
  (`wa-sqlite` + `sqlite-vec`, `vectorStore: 'sqlite'`); its browser wasm path is
  unverified and falls back to in-memory. Native `vec0` KNN, vector result caches, and
  background embedding are future phases summarized in the README. *(HammerTime rejected brute-force at
  code-graph scale and chose vec0; Leadography's bounded demo scale makes in-memory
  viable.)*
- **[VEC-3] Hybrid retrieval.** Fuse dense cosine with a keyword arm (`minisearch`, the
  HammerTime `hybridSearch` pattern) so exact-token and semantic queries both land.
- **[VEC-4] Incremental.** `embedInputHash` skips unchanged re-embeds
  ([INGEST-PIPELINE](./INGEST-PIPELINE.md) REQ-EMBED-4).
- **[VEC-5] Back-references close the loop.** A kNN hit carries the record/entity IRI, so
  a semantic match resolves into the graph (evidence + provenance) and the aggregates
  (its pocket) — which is what drives the map fly-to + highlight
  ([FRONTEND](./FRONTEND.md) S7).

## 9. Inferred & unspoken requirements (this layer)

- **[GIU-1]** The graph is the cold path; folded aggregates are the hot path. The map
  must not query the graph per frame. *(Drives §1.)*
- **[GIU-2]** Aggregates must carry record/sample IRI back-references so a pocket
  expands into a scoped evidence query. *(Drives §5 READ-2.)*
- **[GIU-3]** Cross-upload identity needs a deterministic key-precedence + incremental
  merge, and the merge is itself a provenanced enrichment. *(Drives §6.)*
- **[GIU-4]** Per-upload named graphs are required so an upload can be removed/re-run
  after a remap without a full rebuild. *(Drives §2.)*
- **[GIU-5]** Persistence is optional and user-triggered, but `serializeHotToNQuads`
  must exist for shareable view state. *(Drives §7.)*
- **[GIU-6]** Writes are worker-side and serialized (`GraphMutex`); reads are
  main-thread-requested and concurrent. *(Drives §4.)*
- **[GIU-7]** Provenance must be queryable per field, not just per activity, to power
  the UI's provided/derived/inferred affordances and data-gap warnings. *(Drives
  §4 WRITE-5, §5 READ-3.)*
- **[GIU-8]** The store is self-describing (TBox graph) so SHACL validation and
  cross-platform joins work off shared predicate IRIs. *(Drives §2 GRAPH-3.)*

## 10. Open decisions

- Primary identity is resolved by construction (deterministic IRIs, [ID-1]) — no conflict
  pass is needed. The only open question is whether **secondary** vector reification
  ([ID-2]) runs inline in `reify-entities` or as a post-ingest sweep over settled
  entities. Recommendation: a post-ingest sweep (it needs the vector index populated),
  gated by the `CorefConfig` bands.
- Whether the worker holds one store for all uploads (simpler joins) or one per upload
  with a union view (cleaner removal). Recommendation: one store, per-upload **named
  graphs** (§2) — gets removal without losing joins.
