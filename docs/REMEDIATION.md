# Leadography — Plan/Code Reconciliation Remediation

> The plan docs (PRD, TRD, ARCHITECTURE, INGEST-PIPELINE, GRAPH-STORE, FRONTEND)
> were written as the aspirational design and drifted from what was built. This is
> the tracker for closing every gap — both correcting the docs and building the
> infrastructure they describe. Source of truth is the working tree; where doc and
> code disagree, code wins unless a phase below explicitly builds the missing code.

## Decisions (locked)

- **Graph store tiers — DEFERRED.** `TieredGraphStore.threeTier` (N3 hot + Oxigraph
  warm + Fuseki cold) is future work. `oneTier` (N3, in-browser) is the only tier.
  Docs mark threeTier deferred, not present.
- **`@studnicky/*` primitives — IMPORT** (published on GitHub Packages, v3.x / 0.28.x):
  `concurrency`, `resilience`, `timing`, `context`, `sample-buffer`, `types`,
  `dagonizer-patterns-flow`, `dagonizer-store-indexeddb`. Adopt them, replacing the
  less-mature ad-hoc implementations wholesale.
- **`@noocodec/bot-graph` / `bot-sparql` — PORT.** Both are `private`/unpublished and
  will not be consumable soon. The graph store already exists locally (`src/graph/`);
  only `SparqlBuilder` (from `bot-sparql`) needs porting into the repo and adapting.
- **All DAG nodes already extend Dagonizer base classes** (`ScalarNode`/`MonadicNode`,
  `DecisionNode`) — no handrolled nodes. No work needed there. The pipeline work is the
  EventBus lifecycle and decoupling embedding.
- **Front-end is future.** `FRONTEND.md` is a build descriptor for work that lands
  after the substrate. Interactive components (data-gap warnings, evidence "why",
  hex/heat/trips, schema-mapping panel) are not yet built; docs state them as future.
  The build standard: every interactive component exists in a plain (unstyled) front
  end and is wired into the FSM dispatch/reducer — no styling in scope yet.
- **`maplibre-gl`, `@deck.gl/mapbox` — REMOVE.** Unused; the map is pure deck.gl.

## Data residency (answer to "is all our data in the graph?")

No. The N3 graph holds only the capped sample of canonical records plus provenance.
The **fold accumulator (pockets/counters), the vector index, and the tuning config are
in-memory only** and lost on reload; the graph is never persisted either. IndexedDB is
therefore real, needed infrastructure for non-graph entities — see P7.

---

## Phases

Ordering is substrate-first. **P0 runs first** (naming alignment) so no future agent
inherits a false claim. P1 (dependencies) gates the import phases.

### P0 — Source-of-truth naming alignment *(docs only — FIRST)*
Apply the enumerated 38-edit change list across the 8 docs: test count 694→651;
`InferType`→`FromSchema`; pocket `geoType` is `derived`/`inferred` only (drop
`provided`); LLM backend chain = the 9-provider `BackendMatrix` order; Myrm/Wave E
marked delivered; H3HexagonLayer/TripsLayer marked future; and every false
"already a dependency / already used" package claim reworded to honest current state
(porting/adding planned, cross-referencing this file). **AC:** `grep` finds no `694`,
no `InferType`, no pocket-level `provided` geoType, no "already a dependency" for an
absent package.

### P1 — Dependency hygiene *(package.json)*
Remove `maplibre-gl` and `@deck.gl/mapbox`. Add `@studnicky/{concurrency,resilience,
timing,context,sample-buffer,types,dagonizer-patterns-flow,dagonizer-store-indexeddb}`.
`npm install`; both typechecks + `vite build` stay green. **AC:** install clean, build
green, removed packages absent from the tree.

### P2 — Adopt `@studnicky/*` primitives *(src/, blocked by P1)*
Inventory every ad-hoc concurrency / resilience / timing / trace-context /
rolling-window-sample implementation and replace it with the imported package
(`Semaphore`/`Channel`, `CircuitBreaker`/`TokenBucket`/`DeadLetterQueue`, `Timing`,
`Context`, `SampleBuffer`). Minimalism: replace real equivalents only; do not introduce
speculative usage. **AC:** ad-hoc equivalents removed, tests green, no behavior change.

### P3 — Port `SparqlBuilder` *(src/graph, blocked by P1)*
Copy `@noocodec/bot-sparql`'s `SparqlBuilder` into `src/graph/` and adapt to standards;
replace the raw template-literal SPARQL in `worker.ts` drilldown and the `src/insights`
presets with parameterized builder calls. **AC:** no string-concatenated SPARQL remains;
drilldown + insight tests green.

### P4 — Adopt `dagonizer-patterns-flow` base nodes *(src/nodes, blocked by P1)*
Where existing nodes reimplement gate/reduce/dedupe/group-by behavior, subclass
`PredicateGateNode` / `ReduceNode` / `DedupeByKeyNode` / `GroupByFieldNode` instead.
Apply only where it genuinely simplifies. **AC:** adopted where it benefits, DAG tests
green, topology unchanged in behavior.

### P5 — EventBus lifecycle + decouple embedding *(src/orchestration + app, blocked by P1)*
Introduce a pipeline-level bus topic (`entity:settled`), pass a bus into `DagServices`,
wire it into the worker lifecycle so it actually fires, and make embedding/vector-sink a
proper bus-driven subscriber off the ingest critical path. Myrm `semantic-search` reads
the vector store, so embedding must complete reliably and signal readiness. **AC:** an
`entity:settled` signal fires per settled entity; embedding runs off the scatter's
critical path; Myrm semantic-search returns hits once embedding completes; bus is wired
into lifecycle (not logging-only).

### P6 — Format-detection model *(src/nodes/detection, blocked by P1)*
Separate compression wrapper from content-type: `gz`/`zip` are wrappers around
`csv|json|ndjson`, not peer outputs. `IdentifyFormatNode` reports `{compression,
contentType}`; `DecompressOrSkipNode` unwraps and resolves the inner content-type
cleanly; unknown inner type rejects with a clear reason. **AC:** gz resolves to inner
type without a silent reject path; zip is detected and handled or explicitly rejected
with a clear message; docs match.

### P7 — IndexedDB durability *(src/orchestration + services, blocked by P1)*
Two concerns: (a) wire `IndexedDbCheckpointStore` (`@studnicky/dagonizer-store-indexeddb`)
for DAG resume-after-abort via the `CheckpointStoreInterface` save/load/delete +
`Checkpoint.capture/recall` pattern; (b) durably persist the non-graph entities — fold
accumulator, graph N-Quads snapshot (`serializeHotToNQuads`), and the vector index — so a
reload hydrates without re-ingest. **AC:** abort→resume restores DAG state; reload
rehydrates pockets/graph/vectors from IndexedDB without re-upload; headless degrades
gracefully (no IndexedDB → in-memory).

### P8 — Build `TrafficJoinRecord` *(src/schemas/analysis, isolated)*
Build the missing derived analysis type representing the joined spend↔click↔lead↔postback
record (the join keys are already resolved by `ResolveJoinKeysNode`). Annotate fully;
add a regression. **AC:** `TrafficJoinRecord` schema + `FromSchema` type exist,
description-annotated, with a behavioral test.

### P9 — INGEST-PIPELINE node completeness *(docs, after P5/P6)*
Rewrite §9.2 with the authoritative topology (all chains, all nodes, ordered): remove the
invented `route-record-kind`; include `seed-row`, `model-detect-classify`, `project-quads`,
`project-enrichment`, `currency-normalize`, `score-record`, the graphio chain, and
`SegmentFoldGather`. **AC:** every registered node in `IngestDag.ts` appears in the doc;
no node named in the doc is absent from code.

### P10 — Front-end + graph-store doc reframe *(docs, after P7)*
Reframe `FRONTEND.md` as future-tense build descriptor; mark `threeTier` graph store
deferred in TRD/ARCHITECTURE/GRAPH-STORE; mark H3 hex / heat / trips as the chosen future
layers. Reconcile PRD/PITCH feature claims (data-gap warnings, evidence "why",
schema-mapping) to future. **AC:** no doc states an unbuilt UI feature in present tense;
threeTier is clearly deferred.

---

## Dispatch waves

- **Wave 1 (parallel, disjoint):** P0 (docs) ‖ P1 (package.json). Review both, confirm
  install + build green, before Wave 2.
- **Wave 2 (after P1):** the `src/` import/refactor phases. P2, P3, P4, P5, P6 partitioned
  by file ownership; phases sharing the orchestration core (`worker.ts`, `IngestDag.ts`,
  `DagServices`) sequence through one agent.
- **Wave 3:** P7 (durability), P8 (schema — parallel, isolated).
- **Wave 4 (docs, after code lands):** P9, P10.

Review at every wave boundary: full two-tier `tsc` + `vite build` + unit tests.

---

## Status — delivered

All phases complete. Tree green: node `tsc` 0, app `tsc` 0, `vite build` green, 688 unit
tests pass, eslint clean.

- **P0** — 38 source-of-truth doc edits applied.
- **P1** — `maplibre-gl` + `@deck.gl/mapbox` removed.
- **P2** — adopted where a genuine site exists: **`@studnicky/resilience`** →
  `ResilientLlmClient` (CircuitBreaker + TokenBucket + backoff retry at the
  `LlmDispatchNode` chokepoint, graceful degradation — this is REQ-LLM-11);
  **`@studnicky/timing`** → `PipelineObserver` + `EmbedStage` + `ReifyStage`
  observability spans. No clean site: `@studnicky/cache` (LruCache is access-order,
  cannot express the PULL-eviction `RecordRegistry` / array-semantics sample ring),
  `@studnicky/context` (explicit DI, no prop-drill to remove), `@studnicky/concurrency`
  (no unbounded parallelism; scatter is Dagonizer-bounded). `concurrency`, `context`,
  `sample-buffer`, `types` removed as unused (re-add at a real adoption site).
- **P3** — `SparqlBuilder` ported to `src/graph/sparql/`; drilldown uses typed binding.
- **P4** — `@studnicky/dagonizer-patterns-flow`: no clean fit (fixed `pass/fail` ports
  conflict with domain ports; nodes carry side-effects/async/DI beyond a pure predicate;
  one-row scatter has no in-state list to reduce). Dep removed.
- **P5** — pipeline EventBus wired into the worker lifecycle; `entity:settled` →
  `BusEmbedRunner` (deterministic completion barrier, not `drain()` ordering); embedding
  is decoupled from the scatter critical path; Myrm semantic-search dependency proven.
- **P6** — compression × content-type split; gz re-sniffs inner type; zip rejected clearly.
- **P7** — durable `PersistenceStore` (fold + graph N-Quads + vector index + keyword
  index) with IndexedDB / in-memory degradation, hydrate-on-boot, clear-wipes-store.
  **P7-D2 delivered:** DAG checkpoint-resume via `IndexedDbCheckpointStore`
  (`MemoryCheckpointStore` headless) — `runIngest` recalls a checkpoint by `runId`,
  resumes from the cursor via `Dagonizer.resume`, captures on interrupt, deletes on
  completion. `IngestUploadState` snapshots its serializable fields (Blob excluded).
- **F1** — declared the genuinely-used `@deck.gl/react` + `@types/topojson-specification`;
  removed unused `@deck.gl/geo-layers`; adopted `@deck.gl/aggregation-layers` as a dual
  `HeatmapLayer` (scale-density / poison-density) in the live renderer per the plan.
- **P8** — `TrafficJoinRecord` schema + tests.
- **P9** — INGEST-PIPELINE §9.2 rewritten to the authoritative topology (all 21 nodes;
  invented `route-record-kind` + outer scatter removed).
- **P10** — FRONTEND/PRD/PITCH/README reframed: unbuilt UI is future-tense.

- **T4.4 delivered:** the ingest DAG resolves a real LLM client — `LlmProvider.resolveConfig`
  passes the chosen provider + keys + model across the worker boundary; the worker
  instantiates the adapter via `ProviderInstantiator`, wraps it in `ResilientLlmClient`, and
  injects it into `ModelDetectClassifyNode` (all three sites). Degrades to `NoopLlmClient`
  when no backend is configured or the adapter can't run in the worker (e.g. gemini-nano).

---

## Fan-out integration — delivered (feat/fanout-integration)

All fan-out capabilities and their FE wiring are built and green on this branch:

- **ZIP decompression** — `fflate` in `DecompressOrSkipNode` (single/multi-entry,
  clear rejects on unknown inner type).
- **Comunica richer SPARQL** — `SparqlBuilder` supports UNION + property paths; consumed
  by `lineageQuery.ts` (`owl:sameAs+` identity cluster, `prov:wasDerivedFrom+` provenance
  lineage, via Myrm `trace-lineage`) and the `cross-surface-activity` UNION insight
  preset (`src/insights/presets.ts`). Insight presets + drilldown use OPTIONAL/FILTER/
  GROUP BY/HAVING.
- **64-bit structural hash** — `Hash64` (`src/graph/Hash64.ts`, BigInt FNV-1a) swapped
  into `IriMint` + semantic hashers.
- **Vector store options** — `InMemoryVecStore` (cosine, default browser) + IndexedDB
  snapshot persistence; `SqliteVecStore` (`wa-sqlite`) as the headless/Node-scale option
  (`vectorStore: 'sqlite'`, browser falls back to memory). Native vec0 KNN remains future.
- **Anomaly detection → toast** — `AnomalyDetector` (z-score) → `ANOMALIES_DETECTED` FSM
  event → `ToastHost` popup + `AnomalyPanel`. No Slack/Discord.
- **NarrativeComposer** — evidence-gated, deterministic fallback; fires on evidence load
  (output in `EvidenceView`) and via Myrm `explain-pocket`.
- **Experiments** — `HoldoutSuggester`, `CreativeAngleCorrelator`, `LandingPageDiff`
  → `ExperimentsPanel` + Myrm `run-experiment`.
- **DAG checkpoint-resume** — `IndexedDbCheckpointStore` + `Dagonizer.resume` fully
  wired (P7-D2).
- **S1-COLUMNS schema mapping** — `ShapeObservationAccumulator` + `SchemaInducer` +
  `SchemaMappingPanel` + `InducedAdapter`.
- **Myrm** expanded to 11 query + 12 command capabilities (added: list-anomalies,
  explain-pocket, trace-lineage, run-experiment).
