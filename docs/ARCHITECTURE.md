# Leadography — Architecture

This document shows how the pieces fit together: the end-to-end flow, the concrete
modules behind each stage, and the boundary between what ships for the contest and
what the architecture leaves open for later. It is the synthesis of
[PRD.md](./PRD.md) (what), [TRD.md](./TRD.md) (reuse audit), and
[TODO.md](./TODO.md) (open work). Every named module has been read in the
workspace; this is the assembly, not a wish list.

## 1. Stance & flow

Leadography is a thin, map-first intelligence app that turns a messy bundle of
operator exports into a scored, evidence-backed map of where traffic is genuinely
profitable — a **weather map of traffic truth** the operator reads at a glance and
**queries in plain language**. It is assembled from audited substrate rather than
built from scratch, and it runs entirely in the browser.

Core flow:

```
Ingest → Normalize → Join → Enrich (geo + local time) → Aggregate → Score → Explain → Visualize
```

Principles that govern the whole system:

- **Deterministic truth, narrated second.** Scores are computed by deterministic
  math and are the system of record. An LLM only phrases finished evidence; it
  never originates a finding.
- **Stream, don't block.** Dropped files ingest concurrently; map tiles, stat
  rails, and flagged pockets update as rows are accepted, via bounded parent-side
  folds — not only after full import.
- **Provenance everywhere.** Every canonical row retains its source file, row
  number, and raw fields, so every flagged pocket can be traced back to evidence.
- **Substrate first.** Prefer `@studnicky/*` primitives, then lift higher-order
  geo/math from domain apps. Do not import full application shells.

```mermaid
flowchart LR
  U[Drag-drop CSV/JSON] --> ING[Dagonizer ingest DAG]
  ING -->|json-tology coerce+validate| CAN[Canonical records]
  CAN --> GEO[Geo+TZ enrich]
  CAN --> JOIN[Join keys -> TieredGraphStore edges]
  GEO --> AGG[Fold into geo x daypart x source pockets]
  JOIN --> AGG
  AGG --> SCORE[Deterministic scoring]
  SCORE --> EV[Evidence blocks]
  EV --> LLM[LLM summary - operator language]
  EV --> MAP[deck.gl map + panels]
  LLM --> MAP
```

## 2. Operational substrate

The execution spine outside the DAG layer uses `@studnicky/*` substrate.
Present: `@studnicky/errors` (typed errors) and `@studnicky/json` (codec and
schema-validation primitives).
To be adopted in future phases: `@studnicky/timing` (high-resolution metrics);
`@studnicky/context` (`AsyncLocalStorage`-backed trace-ID propagation);
`@studnicky/concurrency` and `@studnicky/resilience` (semaphore, circuit breaker,
token bucket) for bounded, protected execution; `@studnicky/types`;
`@studnicky/sample-buffer` (bounded rolling-window metrics).

## 3. Orchestration & resilient ingestion — Dagonizer

The import path is a Dagonizer scatter-gather pipeline modeled on the
**Cartographer** example (`Dagonizer/examples/the-cartographer`), which proves the
exact topology.

- **Top-level** (`dag.ts`): `seedRows (pre) → scatter('process-row', sources,
  { gather: 'segment-fold', concurrency, reservoir }) → scoreSegments → done`. The
  scatter source is `AsyncIterable | Array`, so dropped files and future connector
  pulls share one execution model.
- **Per-source ingest** (`IngestSourceDAG`): `selectSource → decompress? →
  routeFormat → parse{Csv|Json|Ndjson} → normalize-fields → coerceTypes →
  validateRecord`. Dirty rows are captured, not dropped silently — a rejected row
  becomes an inspectable artifact the operator can remap without losing the
  session.
- **Gather** (`InsightsFoldGather` pattern): an incremental, O(1)-memory fold of
  per-record results into bounded parent accumulators (`GeoSegmentMetrics`,
  source×daypart accumulators, a capped sample ring). This is what makes the map
  update live and keeps memory flat regardless of upload size.
- **Flow nodes** (to be adopted from `@studnicky/dagonizer-patterns-flow`):
  `PredicateGateNode` (scale-vs-poison routing),
  `ReduceNode` / `DedupeByKeyNode` / `GroupByFieldNode` (aggregation).
- **Checkpointing:** `MemoryCheckpointStore` provides session-scoped resume after
  abort. Browser reload durability is handled by worker snapshots with 24-hour expiry.
  `EventStreamSource`'s resumable producer covers large streamed CSVs.

## 4. Schema, validation & coercion — json-tology

Incoming records are bound to canonical domain schemas before scoring. Leadography
wraps each `@studnicky/json-tology` schema in a `namespace` for a single import
surface (`src/entities/SpendEntity.ts`, etc.).

- `JsonTology.create({ baseIri, schemas })` registers the schema set.
- One `Transform.create(Schema, { decode, encode })` per source format coerces raw
  wire shapes into canonical fields without mutating the schema.
- `jt.instantiate(Schema.$id, rawRow)` runs decode → validate → strip in one call;
  this is the **ingestion firewall** that keeps dirty CSV data out of the scoring
  graph.
- **Unknown CSVs**: `squashage` `ShapeObservationAccumulator.fold` +
  `SchemaInducer.materialize` (both pure, dependency-free) induce a candidate
  JSON-Schema from headers + sample rows; `SchemaMappingPanel` surfaces the mapping
  for operator confirmation; `InducedAdapter` ingests under the confirmed field map.
  Platform fingerprinting ports the Jaccard column-key approach from
  `PropertyFingerprintClassifierNode` as a plain function (overlap of a CSV's
  headers against per-platform key fingerprints).

The greenfield ad record kinds (`spend_fact`, `click_fact`, `lead_fact`,
`postback_fact`, `quality_fact`) — realized as the `SpendEntity` … `QualityEntity`
schemas — do not exist as a set anywhere in the workspace and are authored natively
in Leadography (`src/entities`, `src/domain`); the retained technical contract is
in [TRD.md](./TRD.md).

## 5. Feature extraction — geo & dimensions

- **Geo + timezone** uses the **browser-safe** decoder lifted from
  `Dagonizer/examples/the-cartographer/geo/` — `GeohashTzMap.lookup(lat, lon)` →
  `{ timezone, country, waterBody, locale }` (O(1)), with `CoordTimezone.resolve`
  as fallback and `LocaleTimezone` / `CountryLocale` / `CallingCode` for
  non-coordinate signals. The Cartographer's weighted multi-signal fusion
  (`scoreSignals → scatter(resolve-one-signal) → geo-weighted-fusion`) is copied
  and trimmed to Leadography's modalities (coords, IP, country, phone, locale).
  This module supersedes the server-only `@noocodec/bot-geo-tz` because Leadography
  runs in the browser.
- **Local time** derives the pocket's local hour-of-day and day-of-week from the
  resolved IANA zone via `Intl.DateTimeFormat`.
- **Spatial/temporal bucketing** lifts the pure internals from
  `quadrascope/packages/dimensions` — `Geohash.encode(lat, lon, precision)` for
  coarse regional heat keys and pocket keys, plus the ISO→`YYYY-MM-DD` and
  hour-bin patterns for the time axis. H3 remains a production geo-indexing
  option, not the current map renderer contract.

## 6. Join, identity & storage — TieredGraphStore

Joining spend → click → lead → postback across files is an identity problem.
Leadography resolves the strongest available key (`transaction_id`, `click_id`,
`gclid`, `subid`, `lead_id`; second-tier `fbclid` / `ttclid` / `offer_id` /
landing-page; fallback campaign×geo×local-time-bucket) and records the edges in
`TieredGraphStore` (local `src/graph/` implementation; `@noocodec/bot-graph` is unpublished and not a dependency).

- **`oneTier()`** — in-process N3, browser/dev/demo. The MVP default.
- **`threeTier()`** — N3 hot + Oxigraph warm + Fuseki cold — **DEFERRED**
  (post-contest; not yet implemented). Same `GraphStoreAdapterInterface` when built.
- Named graphs partition by upload/platform; reification quads carry the join
  edges; `sparqlSelect` / `sparqlConstruct` serve join and aggregation queries;
  `serializeHotToNQuads` hydrates a browser session.

The graph is the substrate for cross-upload joins and provenance. For the MVP, the
deterministic score path reads folded aggregates directly; SPARQL is used where a
relationship query is genuinely clearer than an in-memory fold.

## 7. Deterministic intelligence & correlation

This is the core engine. Before any LLM is invoked, normalized records are scored
with ported `shortslop` stimulus math (`packages/graph/src/stimulus/`), which is
pure and liftable.

- **Anomaly & trend** — `PatternOfLife` (rolling mean/std, z-score
  `isAnomalous`) for CPL-deviation and unsubscribe/complaint anomalies;
  `Kalman` (`spikeScore > 2`) for adaptive daypart burst detection;
  `Trend` (`bucketize`, `velocity`, `acceleration`) for rolling pocket
  windows.
- **Signal-intelligence composite** — seven configurable signals, each `{ weight,
  enabled }` in `ConfigEntity.signals`: positive signals — `validity`
  (valid-contact × approved-lead rate), `monetization` (real ROAS/margin),
  `platformTruth` (reported vs real conversions), `cadence` (click-interval
  authenticity); penalty signals — `contamination` (reject + dup + Kalman burst),
  `suppression` (unsubscribe + complaint), `delayedValue` (approval latency).
  Composite = Σ(enabled positive · w) / Σw − Σ(enabled penalty · w), tier-banded.
  Computed in `src/nodes/score/EvaluateBucket.ts` from the fold's counters + click/CPL
  series; the Kalman/PatternOfLife/cadence math is active. `GeoSegmentMetrics.MetricsType.signals`
  carries the per-signal breakdown; `margin`/`revenuePerLead` are real values, not
  placeholders (full mapping and formula in [TRD.md](./TRD.md) §"Scoring design").
- **Banding** — `scoreBandTier`, extended from 3 bands to Leadography's 4 tiers
  (scale / watchlist / uncertain / poison).
- **Greenfield media metrics** — CPL, RPC, revenue-per-lead, delayed-value ratio,
  estimated margin do not exist in the workspace; they are authored natively as
  calculation nodes that feed the dimensions above.
- **Drilldown grouping** — `DrillDown` (with temporal bucketing,
  CIDR/semver/range/date buckets, and generic faceted discovery) is the live
  drilldown path in `worker.ts drilldownFromRetained`. A pure, dependency-free
  module from the leftovers drilldown library.

Every score emits a deterministic **evidence block**: the inputs, the sample size,
the confidence, and the threshold it crossed.

## 8. Presentation & LLM explanation

- **Strict interpolation.** Evidence blocks are locked into a fixed template before
  reaching the model. `LlmProvider` resolves the backend through a 9-provider
  BackendMatrix priority chain: gemini-nano → web-llm → groq → cerebras →
  gemini-api → anthropic → mistral → openrouter → ollama; the first available
  backend wins. The model rephrases the deterministic findings in operator language;
  it is never the system of record for a score; with no evidence, it has nothing to say.
- **Map UI.** The terminus is a WebGL map. `worldmonitor` is a **visual/interaction
  reference only** — it is AGPL-3.0, so no code is ported; Leadography reproduces the
  look with permissive primitives. The 2D map uses `maplibre-gl` with OpenFreeMap vector
  tiles and `@deck.gl/mapbox` `MapboxOverlay` for Leadography overlays. The 3D globe uses
  deck.gl `_GlobeView` with a deck-rendered earth/country fallback. Data layers include
  `ScatterplotLayer`, `ArcLayer`, dual `HeatmapLayer` density passes, `TripsLayer`,
  selected-pocket and drilldown overlays, record LOD, geohash LOD, gated pulse rings,
  and timeline/windowed-density overlays. `MAP_READY` fires when the active renderer
  loads; `FLY_TO` is gated on `mapReady`; stage view state is cached across mode
  switches. Map files:
  `src/app/map/{LeadoMap.tsx, MapLibreCanvas.tsx, LeadoLayerFactory.ts,
  BasemapStyleTheme.ts, worldCountries.ts, worldAtlas.d.ts}`.
- **Conversational agent — Myrm.** `src/myrm/` + `src/app/myrm/`.
  A bounded ReAct loop (`MyrmStep`: thought → action → observe) over a capability
  registry (`MyrmCapabilities`) of 29 query capabilities and 41 command
  capabilities that map to `AppEvents` via `MyrmActions`. Visual answers are
  command-driven: `show-insight`/`show-search` open Enrichments, `run-experiment`
  writes an experiment enrichment drilldown projection and opens Enrichments, `open-drilldown`
  updates the left-rail drilldown state, and deterministic business routes open Pockets, Rejects, Data
  Gaps, or Anomalies from the question context. Myrm-only query tools read into the
  scratchpad: guarded `compose-sparql`, structured `query-graph`, `trace-lineage`,
  `describe-schema`, and deterministic `map-diagnostics`.
  Map and Drilldown commands route through `MyrmActions.toEvents` and existing
  FSM events only; Myrm does not mutate map components, panel state, worker
  state, or Drilldown state directly.
  Non-destructive: it does not clear data, upload user files, or cap state; demo
  generation uses the visible `GenConfigEntity` state and dispatches through the
  same FSM as the Demo Data panel. The chat surface is `MyrmPanel`;
  the agent runs on the main thread, reads worker data through `WorkerQueryClient`,
  and dispatches its command events through the runtime. With no LLM backend present
  it degrades to deterministic ranking, anomaly, data-quality, data-gap, lead-volume,
  dimension, and experiment routing before falling through to semantic search.
- **Operator shell.** Map-first canvas framed by dense, readable panels: left
  (upload / schema map / filters / Drilldown controls), right (flagged pockets /
  evidence / recommendations), bottom (consumer analysis panels and Drilldown readout).
  Progressive disclosure on zoom;
  visible status for live / cached / low-confidence states; compact counters
  (mapped leads, profitable regions, poison regions, unknown regions).

## 9. MVP core vs extensibility boundary

The architecture is deliberately layered so the contest build ships while leaving
clean seams for the roadmap — the "extensible architecture" the contest rewards.

**Ships for the contest (core):** Dagonizer ingest DAG · `@studnicky/json-tology`
canonical records · browser-safe geo/timezone enrich · key-based join · `oneTier` graph ·
7-signal configurable deterministic scoring · evidence blocks · in-browser LLM (forced-tool
classification + explanation) · real-time in-browser embedding + semantic "ask-your-data"
search · MapLibre/deck.gl 2D map + deck.gl `_GlobeView` globe + panels · sample-dataset loader.

**Left open by the architecture (roadmap):**

- `threeTier` graph (Oxigraph + Fuseki) with full RDF reification and lineage —
  same adapter interface, so it is a config swap.
- Native vec0 KNN at scale — `SqliteVecStore` (`wa-sqlite`) ships as a headless/Node
  option (`vectorStore: 'sqlite'`); the in-browser in-memory semantic index is the
  core. Native `vec0` KNN replaces the JS cosine scan for production scale, with
  implementation detail tracked in [TODO.md](./TODO.md).
- Server-backed ingestion and performance — connector credentials, durable DAG queues,
  object storage, columnar history, materialized pocket cubes, precomputed map tiles,
  streaming deltas, and query caches. The browser-first contest build proves the loop;
  the server-backed form is the intelligence-scale version.
- Direct platform & postback connectors — `ripperoni`'s HTTP/DAG stack is the
  closest fit, and connector pulls reuse the same scatter source contract as file
  uploads.
- OPFS multi-device sync and persistent multi-session / multi-user accounts.

These are additive against the canonical model and the DAG/adapter seams; none
requires reworking the core.

## 10. Canonical memory model

The app state treats the graph explorer as a pointer-only view: graph payloads
never live in the FSM, graph loading state is transient in the component tree,
and no extra serialized graph/vector caches sit in UI state.

`src/graph/GraphReadSession.ts` and `src/semantic/VectorReadSession.ts`
provide version-pinned, read-only views over the graph and vector stores —
an immutable `ReadSessionVersionType` marker, `.release()`, `.isCurrentFor()`,
and a detached accessor captured once at `pin()` (unit tested in
`tests/e2e/read-session-lifecycle.test.ts`).

Remaining memory boundary: the worker's `AppendOnlyGraphPublisher` and
`AppendOnlyVectorPublisher` still manage their own private clone-and-chain
fields (`#commitSnapshot`, `#nextDetachedSnapshotPromise`,
`#ownsDetachedSnapshot`) rather than consuming the read-session types above,
and `activeGraphRuntimeState.detachedGraphStoreCache`/
`activeSemanticRuntimeState.detachedSemanticSnapshotCache` still hold the
detached clones those publishers hand off across the append→persist→sync
path. Routing the publishers through `GraphReadSession`/`VectorReadSession`
and removing those caches is a delicate rewrite of the exact code the
F-PERF/aggregate-delta correctness tests exercise — scoped as a dedicated
follow-up rather than rushed alongside unrelated work.

Release-prep checks for this area:

- App state never stores graph/vector payload arrays.
- Graph view rehydrates from IDs and version markers, not payload snapshots.
- Worker serialization still produces correct persistence artifacts.
- Typecheck and runtime smoke tests cover the graph and semantic paths.
