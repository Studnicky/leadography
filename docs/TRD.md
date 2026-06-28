# Leadography — Technical Requirements

## Summary

Leadography is built as a thin new product on top of audited substrate already
present in the workspace. The rule is **reuse primitives and patterns, not whole
applications**, and **substrate first, then higher-order geo/math from domain
apps**.

This document is grounded in a direct source audit of the referenced workspace
projects. Where it names a module, that module has been read and its public API
verified; paths and symbols are real, not aspirational. The end-to-end wiring is
in [ARCHITECTURE.md](./ARCHITECTURE.md); the ingestion model is in
[INGESTION-RESEARCH.md](./INGESTION-RESEARCH.md).

## Architecture stance

The contest stack stays simple and ships in a browser:

- **frontend** — map-first web app (deck.gl `MapView`/`_GlobeView`, no maplibre)
- **ingestion** — drag-and-drop; CSV day-0, JSON/NDJSON first-class internally;
  streamed through a Dagonizer scatter-gather pipeline that yields partial results
- **orchestration** — Dagonizer DAGs for the import → score → explain flow, with
  browser-durable checkpointing
- **schema** — `@studnicky/json-tology` canonical entity schemas with runtime
  validation/coercion
- **geo + time** — the browser-safe geo decoder from Dagonizer's Cartographer
- **storage** — graph backend (`TieredGraphStore`) for cross-upload join edges and
  reification; `oneTier` (in-memory N3) for the demo; `threeTier` is **DEFERRED** (post-contest)
- **analysis** — deterministic scoring first (ported `shortslop` stimulus math),
  LLM explanation second
- **primitives** — `@studnicky/*` substrate before reaching into app-specific code

Leadography stays opinionated about ingest: accept raw operator exports without
warehouse prep; normalize into a canonical event substrate early; stream into map
aggregates as rows are accepted; preserve row-level provenance to explain every
flagged pocket.

## Reuse priority

For implementation decisions, in order:

1. `@studnicky/*` substrate for generic primitives (`@studnicky/errors` and `@studnicky/json` are present; others planned — see REMEDIATION P1/P2)
2. **Dagonizer** for orchestration **and** the browser-safe geo decoder
3. `@studnicky/json-tology` for canonical schemas, validation, and coercion
4. **quadrascope** `Geohash.encode` / `H3.encode` (ported) internals for pocket bucketing
5. **shortslop** stimulus math (ported) for traffic-quality scoring
6. **leftovers** drilldown modules for the bottom-panel grouping
7. **squashage** induction for unknown-CSV schema proposal
8. `TieredGraphStore` for join-edge storage (local `src/graph/` implementation; `@noocodec/bot-graph` is unpublished and not a dependency)
9. **worldmonitor** for map-UI interaction patterns only (AGPL — visual reference,
   no code copied; see below)

## Reuse approach & licensing

**Port and update in place.** The reference projects exist to be cannibalized. The
default for **owned** workspace code (`@studnicky/*`, `@noocodec/*` — Dagonizer,
shortslop, json-tology, squashage, leftovers, quadrascope, resume-generator, and the
rest) is to **copy the relevant chunks directly into Leadography** — into DAG nodes,
modules, and React components — **then update them in place** to meet our standards
(strict `tsconfig`, full substrate eslint, named primitives, explicit nulls). This is
faster and lower-risk than reimplementing from scratch; the audited modules named
throughout this document are the copy targets.

**worldmonitor is the exception — reference only.** worldmonitor is **AGPL-3.0**
(© Elie Habib), and Leadography is served from GitHub Pages. Porting any worldmonitor
code would force the entire app — including the owned substrate ported alongside it —
under AGPL with mandatory source disclosure to every user. Leadography therefore copies
**no worldmonitor code**; its visualization look is reproduced on the permissive
primitives directly (deck.gl — MIT; maplibre-gl — BSD-3; `@protomaps/basemaps`,
`pmtiles`), with worldmonitor as a **visual/interaction reference only**.

**License-check before porting any third-party.** Owned workspace projects are safe to
port. Any listed reference that is not the owner's must have its license verified before
its code is copied — worldmonitor is the known AGPL case.

## The assembled stack, by pipeline stage

`Ingest → Normalize → Join → Enrich (geo + local time) → Aggregate → Score →
Explain → Visualize`

### 1. Orchestration & ingestion — Dagonizer

Leadography already imports `@studnicky/dagonizer` (`DAGBuilder`, `Dagonizer`) and
builds a two-node row processor. The target shape copies the **Cartographer
example** (`Dagonizer/examples/the-cartographer`), which proves exactly the ingest
topology Leadography needs.

Copy as pattern:

- `dag.ts` top-level — `seedEvents (pre) → scatter('process-stream', sources,
  { gather: 'insights-fold', concurrency, reservoir }) → summarize → done`. The
  scatter source is `AsyncIterable | Array`, so dropped files and streamed
  fetches share one path. Leadography's skeleton: `seedRows (pre) →
  scatter('process-row', { gather: 'segment-fold' }) → scoreSegments → done`.
- `embedded-dags/IngestSourceDAG.ts` — `selectSource → decompress? → routeFormat
  → parse{Csv|Json|Ndjson|Yaml} → normalize-fields → coerceTypes → validateEvent`.
  This is the CSV/JSON ingest path; adapt the field-map config to Leadography's
  column schemas.
- `core/InsightsFoldGather.ts` — incremental O(1)-memory gather. Leadography's
  "aggregate by geo/daypart/source" step is structurally identical: replace the
  region accumulators with `GeoSegmentMetrics` (spend, clicks, leads, postbacks,
  CPL, CVR) and the journey accumulators with source×daypart accumulators. The
  `initial / reduce / finalize` accessor contract copies verbatim.
- `services/EventStreamSource.ts` — the resumable `AsyncIterable<Record>` producer,
  for streaming large CSVs rather than materializing them.

To be adopted from `@studnicky/dagonizer-patterns-flow` (REMEDIATION P4; not yet a dependency):

- `PredicateGateNode` — gate scale-vs-poison routing.
- `ReduceNode`, `DedupeByKeyNode`, `GroupByFieldNode` — the aggregation step.

Checkpointing (Leadography runs in the browser): planned (REMEDIATION P7) —
`IndexedDbCheckpointStore` from `@studnicky/dagonizer-store-indexeddb` (not yet
a dependency) as the browser-durable default (HITL/resume-ready); `OpfsCheckpointStore`
where OPFS is available; `MemoryCheckpointStore` for the in-memory demo. `SqliteStore` is
Node-only — skip for the web build.

Skip for MVP: the LLM adapter/embedder packages except one explanation adapter
(below); `dagonizer-patterns-graph` / `RdfStore` (no SPARQL in the score path);
the worker-thread executor (in-process scatter suffices).

### 2. Geo + local time — Dagonizer Cartographer `geo/`

The mature, **browser-safe** geo substrate lives at
`Dagonizer/examples/the-cartographer/geo/`. It is self-contained, tested, and
uses no `node:fs` / `Buffer` (it decodes base64 binary artifacts via `atob` /
`DataView`). This is the correct choice for a web app and supersedes the
server-only `@noocodec/bot-geo-tz`.

Lift directly (copy the `geo/` directory plus its three data artifacts):

- `GeohashTzMap` — `new GeohashTzMap(); map.lookup(lat, lon)` →
  `{ timezone, country, waterBody, locale }`, O(1) per call (geohash-4 table with
  depth-5 boundary fallback). 89 IANA zones, 198 countries, 761 water bodies.
- `CoordTimezone.resolve(lat, lon)` → `{ timezone, country }` — nearest-neighbour
  fallback for cells outside the table.
- `LocaleTimezone.toIana(localeTag)` — BCP-47 → IANA (low-confidence fallback).
- `CountryLocale.forIso2(code)` — ISO-2 → primary BCP-47 locale.
- `CallingCode.countryFor(phone)` — E.164 prefix → ISO-2 country, offline.

Copy as pattern: the multi-signal fusion in
`embedded-dags/GeoSourceResolveDAG.ts` (`scoreSignals → scatter(resolve-one-signal)
→ geo-weighted-fusion`). Leadography has fewer modalities (coords from postback,
IP, country code, phone, locale); trim to those and keep the weighted fusion.

Local-time features (`hourIn`, `weekday`) come from the resolved IANA zone via
`Intl.DateTimeFormat` (the pure pattern in `@noocodec/bot-time` `LocalTime` is a
clean reference if a helper is wanted).

### 3. Pocket bucketing — quadrascope dimension internals

Lift the pure bucket-key generators (zero external deps) from
`quadrascope/packages/dimensions/src/extractors/spatial/internals/`:

- `Geohash.encode(lat, lon, precision)` — geohash cell key for coarse regional heat.
- `H3.encode(lat, lon, resolution)` — H3 hexagon key for pocket display
  (pairs with deck.gl's `H3HexagonLayer` — future layer).

For the time axis, the ported `Time.isoToDay` (ISO → `YYYY-MM-DD`) and
`Time.isoToHourBin` cover daypart keys. The full
`DimensionExtractorInterface` quad pipeline and the `SparqlExtensionFunctions`
(`withinGeohash`) are heavyweight for the MVP — use the internals directly. The
numeric/enum encoders (`DateEpochEncoder`, `EnumRankEncoder`) are ML-similarity
tools for later, not the map MVP. The WebGPU renderer and graph-physics layers are
out of scope.

### 4. Canonical schema, validation, coercion — json-tology

`@studnicky/json-tology` is already a dependency. Its native schema pattern is a
plain `as const` JSON-Schema object plus `FromSchema<typeof Schema>`; Leadography
wraps each in a `namespace` for a single import surface
(`src/entities/SpendEntity.ts`):

```ts
import type { FromSchema } from '../schemas/FromSchema.js';

export namespace SpendEntity {
  export const Schema = {
    $id: 'urn:leadography:entity:spend',
    type: 'object',
    properties: { campaignId: { $ref: ... }, date: { $ref: ... }, spend: { $ref: ... } },
    required: ['campaignId', 'date', 'spend'],
  } as const;
  export type Type = FromSchema<typeof Schema>;
}
```

Wire ingestion with the real API (audited at `json-tology` v0.26.0; Leadography
imports it as `@studnicky/json-tology`, with subpath entries `/schema`, `/value`,
`/types`):

- `JsonTology.create({ baseIri, schemas, enableTypeCast?, enableDefaults? })`
  registers the schema set. `enableTypeCast` coerces `"123" → 123`;
  `enableDefaults` fills schema defaults.
- `Transform.create(Schema, { decode, encode })` attaches a raw-wire → canonical
  coercion to each schema (one `Transform` per source format: Everflow, Taboola,
  Meta, …); it never mutates the schema, and `Transform.chain(Schema, [...])`
  composes multiple stages.
- `jt.instantiate(Schema.$id, rawRow)` runs decode → validate → apply-defaults →
  strip-unknowns in one call and throws `InstantiationError` on failure — the
  trust-boundary call for each CSV row. `jt.validate(id, data)` never throws and
  returns an iterable `ValidationErrors` with an `.ok` boolean; `jt.is(id, data)`
  is the type guard.
- `Compose.{pick,omit,extend,partial,required,discriminatedUnion}` derive related
  schemas (e.g. a strict postback variant) without re-authoring fields.

RDF projection is available but optional for the MVP: `jt.toQuads(Schema, data)` /
`jt.fromQuads`, `jt.toTbox()`, `jt.toShacl()` / `jt.validateWithShacl(shapes,
quads)`, and `jt.aboxGraph(quads)` for fluent typed traversal. Naming note for the
prior architecture draft: `SchemaGraph` exists but is internal (reach it via
`jt.registry.graph(id)`); `SchemaCompiler` does **not** exist; `ShaclValidator` is
internal (use `jt.validateWithShacl`). `AboxGraph` and `GraphEngine` are the public
graph exports.

### 5. Unknown-CSV schema induction — squashage

Real uploads do not arrive with stable schemas. Copy two pure modules from
`squashage/src/induction/` (they are internal to `@studnicky/squashage` — not in
its export map — so lift the source; the only dep is a `Logger` used for
collision warnings, trivially stubbed):

- `ShapeObservationAccumulator.createEmpty(className)` + `fold(observation, row)` —
  commutative (row order irrelevant); tracks per-property type histogram, capped
  distinct values, URL-pattern counts, numeric ranges. Zero imports.
- `SchemaInducer.materialize(shapeCache, { baseIri })` — deterministic JSON-Schema
  2020-12 output (enums for low-cardinality strings, integer-vs-number detection,
  nested-object extraction).

Squashage induction is the **no-match path**: model detection itself is the
**coin-sorter** — noocodec `@noocodec/schema-json` `SchemaValidator.classify` structurally
classifies an incoming record against the per-vendor json-schemas (`passCount > 1` =
ambiguous). When nothing classifies (a novel/unknown shape), run the column headers +
sample rows through `ShapeObservationAccumulator` + `SchemaInducer` to induce a candidate
schema and offer it in the left-rail panel for the operator to confirm; the `DecisionNode`
LLM `detect-model` fallback covers the still-ambiguous case. Skip `EntityIndex.build()`
(Node FS, tied to squashage's IRI policy); identity comes from deterministic IRIs
([INGEST-PIPELINE](./INGEST-PIPELINE.md) REQ-ONT-6), not an href map.

### 6. Join & storage — TieredGraphStore

The graph store is a LOCAL implementation in `src/graph/`
(`TieredGraphStore.oneTier()`); `@noocodec/bot-graph` is not a dependency
(unpublished; future packaging planned). Use `TieredGraphStore.oneTier()` as the
join-edge and reification store for the demo:

- `oneTier(log?)` — N3-only, in-process, browser/dev/test. The demo default.
- `threeTier(config, log?)` — N3 hot + Oxigraph warm + Fuseki cold —
  **DEFERRED** (post-contest; not yet implemented). Same `GraphStoreAdapterInterface`
  when built.
- Key methods: `connect` / `disconnect`, `addTriples(triples, { graph })`,
  `getTriples(pattern)`, `sparqlSelect` / `sparqlConstruct` / `sparqlUpdate`,
  `coldLoadNamedGraph`, `serializeHotToNQuads` (browser hydration).

Use named graphs (`options.graph`) to partition by upload or platform; construct
reification quads to link spend → click → lead → postback across files;
`sparqlSelect` / `sparqlConstruct` power join and aggregation queries. Torreya's
`TorColdStore` is a different dependency lineage (`@pokemontology/graph`) — do not
import it; mirror only its `fromEnv()` factory pattern if a production composition
root is needed.

### 7. Scoring — ported shortslop stimulus math (the critical layer)

The analysis layer is the core of the product. The reusable math lives in
`shortslop/packages/graph/src/stimulus/` and is largely pure.

Lift directly (zero coupling, copy as-is):

- `PatternOfLife` — `baseline(series, window)` → `{ mean, std }`;
  `deviation(value, b)`; `isAnomalous(value, b, sigma=2)`. Drives CPL-deviation,
  unsubscribe-rate anomaly, cadence-regularity detection.
- `Kalman` — constant-acceleration filter; `update(count)` /
  `overSeries(counts)` → `{ level, velocity, acceleration, spikeScore }`.
  `spikeScore > 2` flags a statistically anomalous daypart burst, adapting to each
  pocket's own history. Used for CPL/click spike detection.
- `Trend.velocity(counts)` / `acceleration(counts)` — pure arithmetic over
  rolling bucket windows.
- `Disagreement.computeDisagreement(a, b)` — `2·min/max(1, a+b)`; remapped
  as a converting-vs-non-converting split score.

Port the math (keep formulas, replace `SparqlBinding[]` input with plain evidence
bags):

- `SourceEvaluator` — the four `compute*` dimension functions + weighted composite
  + Admiralty bucket mapping + cold-start guard. Remapped to traffic quality (see
  below).
- `Trend.bucketize` — `Math.floor((t − windowStart) / bucketMs)`; the
  "topic" key becomes the pocket key, `observedAt` becomes the click timestamp.
- `scoreBandTier(score, thresholds)` — copy and extend from 3 bands to Leadography's
  4 tiers (`scale / watchlist / uncertain / poison`).
- `Config.SourceEvalType` / `Config.Baseline.Type` field shapes and defaults
  (`bucketMs 300_000`, `bucketCount 288`, `cvThreshold 0.5`, `driftSigma 2.0`,
  `minBaselineSamples 5`, `baselineMax 50`) → a plain TypeScript config interface.
- `appendBounded` (from `FoldBaselineNode`) and `parseHistoryRows` (from
  `DetectDriftNode`) — small pure helpers, copy verbatim and retype.

Mirror the topology, reimplement the nodes: the `sourceeval` DAG shape
(`gather → evaluate → fold-baseline → detect-drift`) is the right mental model,
but the node classes are entangled with shortslop's runtime — rebuild them as
Leadography Dagonizer nodes.

### 8. Drilldown grouping — leftovers

Lift directly (pure, dependency-free) from `leftovers/drilldown/src/modules/`:

- `DataAnalyzer.analyze(records, options)` → `{ properties, recommendedGrouping }`
  — samples records, discovers groupable properties, recommends a grouping order
  by ascending cardinality.
- `HierarchicalGrouper` — `group(records, { propertyPriority })` → `GroupNode`
  tree; `buildPathIndex` / `findNodeByPath` for O(1) expand/collapse navigation;
  numeric range grouping built in.
- `matcherHandlers` / `matcherHandlersByType` — CIDR / semver / date / range
  handlers for grouping within a pocket.
- `RulesProcessor` — `process(records, rules)` for explicit bucket definitions
  (date ranges, numeric spend bands), `generateRules` to auto-derive them, and
  `flattenToGroups(tree)` to yield leaf record arrays ready to render as table
  rows.

For the bottom-panel drilldown, feed joined records with
`propertyPriority: ['campaign_id', 'creative_id', 'page_id', 'offer_id']`. The
package (`@noocodec/drilldown`) has zero runtime dependencies — copy `src/`
directly into Leadography.

### 9. Explanation — Dagonizer LLM adapter

Deterministic evidence blocks are composed into a fixed template, then summarized
via `LlmProvider`, which resolves the backend through a 9-provider BackendMatrix
priority chain: gemini-nano → web-llm → groq → cerebras → gemini-api → anthropic →
mistral → openrouter → ollama; the first available backend wins. The model phrases
the evidence in operator language; it is never the system of record for a score.
(See ARCHITECTURE §7.)

### 10. Visualization — deck.gl MapView/\_GlobeView (worldmonitor as reference)

`worldmonitor` is a visual/interaction reference, **not a code donor** — it is
**AGPL-3.0**, so no worldmonitor code is copied. Leadography reproduces the look on
the permissive library stack with a fresh `LeadoMap` component:

- `@deck.gl/react` `<DeckGL>` with `MapView` (2D mercator) and the experimental
  `_GlobeView` (3D globe), toggled via the `views` prop on `SET_MAP_MODE`
- Basemap: `GeoJsonLayer` of bundled `world-atlas` country polygons over a dark-ocean
  `SolidPolygonLayer` — **no maplibre-gl, no `@deck.gl/mapbox`, no PMTiles, no tile
  server**
- `ScatterplotLayer` nodes with pixel-clamped LOD (`radiusUnits:'meters'` +
  `radiusMinPixels`/`radiusMaxPixels`, radius ∝ √count) so nodes stay visible at any
  zoom; `ArcLayer` flows; highlight ring for the selected pocket
- `MAP_READY` fires from deck's `onLoad`; `FLY_TO` is gated on `mapReady`; the globe
  reframes onto the data centroid on 3D toggle
- Map files: `src/app/map/{LeadoMap.tsx, LeadoLayerFactory.ts, worldCountries.ts, worldAtlas.d.ts}`
- Retired: `maplibre-gl`, `@deck.gl/mapbox`, `MapCamera`, `DarkBasemapStyle`,
  protomaps/PMTiles basemap

## Leadography domain model

Two layers, authored natively in `src/entities` (json-tology schemas) and
`src/domain` (domain wrappers), validated via `@studnicky/json-tology`:

- **Canonical record entities** — one per record kind defined in
  [INGESTION-RESEARCH.md](./INGESTION-RESEARCH.md) (`spend_fact`, `click_fact`,
  `lead_fact`, `postback_fact`, `quality_fact`): `SpendEntity`, `ClickEntity`,
  `LeadEntity`, `PostbackEntity`, `QualityEntity`, alongside the existing
  `CampaignEntity`. (`SpendEntity` … `PostbackEntity` and `CampaignEntity` already
  exist; `QualityEntity` is greenfield.)
- **Derived analysis types** — `TrafficJoinRecord`, `TrafficSegment` (a scored
  segment is a *pocket*), `TrafficPocketScore`, `Recommendation`, `DataGap`.

Schema concerns: source provenance and raw-field retention; normalized UTC
timestamp plus timezone-local derivations; explicit confidence fields; nullable
quality metrics without coercing false certainty; a WGS-84 geo-point pattern
(`{ latitude: [−90,90], longitude: [−180,180] }`, the constraint pattern from
shortslop's `geo-point.entity.ts`) rather than loose lat/lon bags. Canonical record
kinds and field lists are specified in
[INGESTION-RESEARCH.md](./INGESTION-RESEARCH.md).

## Scoring design

Deterministic first — cost efficiency, realized value, quality validity,
contamination risk, sample-size confidence, variance/stability, threshold-band
classification. LLM second — summarize why a pocket matters in operator language,
never the system of record for the score.

### 7-signal intelligence model (`ConfigEntity.signals`)

Each signal is `{ weight, enabled }` in the canonical config, so operators can tune
or disable any signal without code changes. Computed in `src/nodes/score/EvaluateBucket.ts`
from the fold's counters + click/CPL series. `GeoSegmentMetrics.MetricsType.signals`
carries the per-signal breakdown.

**Positive signals (boost score):**

| Signal | Measures |
| --- | --- |
| `validity` | valid-contact rate × approved-lead rate |
| `monetization` | real ROAS / margin (revenue-per-lead − cost-per-lead) |
| `platformTruth` | reported conversions vs real postback conversions |
| `cadence` | click-interval authenticity (inter-click CV realism) |

**Penalty signals (reduce score):**

| Signal | Measures |
| --- | --- |
| `contamination` | reject + dup rate + Kalman burst `spikeScore` |
| `suppression` | unsubscribe + complaint anomaly |
| `delayedValue` | approval latency (value arrives late or not at all) |

Composite:

```
pocketScore = Σ(enabled positive · w) / Σw  −  Σ(enabled penalty · w)
```

`scoreBandTier` (4-tier) maps `pocketScore` to scale / watchlist / uncertain / poison;
the Admiralty grade gives a secondary label. `margin` and `revenuePerLead` are real
values computed from the fold's counters — not placeholders.

## Geo-timezone extraction & post-contest packaging

For the contest, workspace-link the Cartographer `geo/` module directly (copy the
directory into Leadography or reference it). Post-contest, promote it to a neutral
standalone package (candidate name `@studnicky/geo-tz-tools`) with browser+Node
notes and tests for land, border-ambiguity, ocean/water-body, and locale-fallback
cases — then re-point Leadography (and later noocodec-bot / quadrascope) at it.

## Implementation split

### Contest MVP (ships by July 4)

One web app: CSV upload → `json-tology` canonical records → join → browser-safe
geo/timezone enrich → deterministic scoring → deck.gl map + panels → evidence pane
→ LLM explanation → sample-dataset loader. Graph store in `oneTier` mode.
Substrate-backed execution throughout.

### Post-contest hardening (roadmap)

`threeTier` graph (Oxigraph + Fuseki) with reification; embeddings/vector
semantic search; direct platform and postback connectors (the `ripperoni` HTTP/DAG
stack is the closest fit); anomaly alerting and Slack/Discord delivery; resumable
large-import DAG runs; richer graph lineage; automated holdout/retest. The clean
`GraphStoreAdapterInterface` and Dagonizer DAG seams make each of these additive,
which is the "extensible architecture" the contest rewards.

## Risks

- overbuilding orchestration before the CSV workflow is proven
- porting too much from any single app instead of lifting the audited modules
- letting LLM explanation blur deterministic evidence
- committing to RDF/graph projection or embeddings before the operator workflow is
  sharp — keep them in `oneTier` / roadmap until the map and scoring earn them
