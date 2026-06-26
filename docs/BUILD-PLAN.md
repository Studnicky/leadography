# Leadography — Build Plan: Reuse Manifest, Greenfield & Gaps

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [INGEST-PIPELINE](./INGEST-PIPELINE.md) ·
> [GRAPH-STORE](./GRAPH-STORE.md) · [FRONTEND](./FRONTEND.md)). This is the
> reconciliation across all of them: **what we copy** (and from where, and how it is
> used), **what we author** (greenfield), and **what is still unpinned** (gaps /
> missing modules / decisions). Reuse policy: port-and-update-in-place from owned
> projects; worldmonitor is AGPL → reference only ([TRD](./TRD.md) "Reuse approach &
> licensing").

Status column legend: **use** = install/import an existing package as-is · **copy**
= lift the source file(s) into our tree and update to standard · **port** = copy the
logic, re-type/rewire to our shapes · **pattern** = author fresh against a named
reference (not copy-paste) · **ref** = visual/interaction reference, no code.

---

## 1. Reuse manifest — what to copy, from where, used as what

### Orchestration & ingest (Dagonizer — owned)

| Source (path) | Status | Becomes in Leadography |
| --- | --- | --- |
| `@studnicky/dagonizer` (DAGBuilder, Dagonizer runner) | use | the pipeline engine (already a dep) |
| cartographer `embedded-dags/IngestSourceDAG.ts` | pattern | `ingest-upload` DAG (our finer §9 topology) |
| cartographer `dag.ts` scatter/gather skeleton | pattern | `leadography-import` top-level DAG |
| cartographer `core/InsightsFoldGather.ts` | port | `segment-fold` gather → `GeoSegmentMetrics` |
| cartographer `services/EventStreamSource.ts` | port | resumable upload stream source |
| cartographer `embedded-dags/GeoSourceResolveDAG.ts` | port | weighted multi-signal geo fusion |
| `dagonizer-patterns-flow` (PredicateGate, Reduce, DedupeByKey, GroupByField) | use + subclass | scale/poison gating + aggregation nodes |
| `dagonizer-store-indexeddb` (`IndexedDbCheckpointStore`) | use | browser-durable DAG checkpointing |
| `dagonizer-executor-web` (Web Worker pool) | use | run the ingest DAG off the UI thread |

### Geo + time (Dagonizer cartographer `geo/` — owned)

| Source | Status | Becomes |
| --- | --- | --- |
| cartographer `geo/` dir (`GeohashTzMap`, `CoordTimezone`, `LocaleTimezone`, `CountryLocale`, `CallingCode`) + 3 data artifacts | copy | browser-safe geo/timezone resolution |
| `@noocodec/bot-time` `LocalTime` | use / ref | local hour-of-day / weekday derivation |

### Dimensions (quadrascope — owned)

| Source | Status | Becomes |
| --- | --- | --- |
| `dimensions/.../internals/geohashEncode.ts` | copy | `Geohash.encode` — coarse geo heat bucket keys |
| `dimensions/.../internals/h3CellEncode.ts` | copy | `H3.encode` — H3 pocket hex keys (feeds `H3HexagonLayer`) |
| `YearMonthDayExtractor` / `HourBin` parse pattern | pattern | `Time.isoToDay` / `Time.isoToHourBin` — time-bucket keys |

### Schema / validation / induction (json-tology + squashage — owned)

| Source | Status | Becomes |
| --- | --- | --- |
| `@studnicky/json-tology` (create, Transform, Compose, instantiate/validate/is, toQuads/toTbox/toShacl, validateWithShacl, AboxGraph) | use | the schema + coercion + RDF projection layer (already a dep) |
| squashage `induction/ShapeObservationAccumulator.ts` | copy | unknown-CSV shape accumulation |
| squashage `induction/SchemaInducer.ts` | copy | candidate-schema induction (stub its Logger) |
| squashage `PropertyFingerprintClassifierNode` Jaccard logic | port | platform fingerprinting (~8-line pure fn) |

### Scoring / analysis / provenance / retry (shortslop — owned)

| Source | Status | Becomes |
| --- | --- | --- |
| `stimulus/PatternOfLife.ts` | copy | rolling baseline + z-score anomaly |
| `stimulus/KalmanTopicFilter.ts` | copy | `Kalman` — adaptive daypart spike detection |
| `stimulus/TrendAnalyzer.ts` (velocity/acceleration) | copy | `Trend.velocity` / `Trend.acceleration` — rolling-window trend |
| `stimulus/TrendAnalyzer.ts` (bucketize) | port | `Trend.bucketize` — pocket × time bucketization |
| `stimulus/Disagreement.computeDisagreement` | copy | convert/non-convert split score |
| `stimulus/SourceEvaluator.ts` (compute*, composite, Admiralty) | port | traffic-quality dimension scoring |
| `modules/.../scoreBandTier.ts` | copy + extend | 4-tier scale/watchlist/uncertain/poison |
| `SourceEvalConfig` / `BaselineConfig` field shapes | port | `Config.SourceEvalType` / `Config.Baseline.Type` — plain scoring-config interface |
| `FoldBaselineNode.appendBounded`, `DetectDriftNode.parseHistoryRows` | copy | bounded-history helpers |
| `signal/.../geo-point.entity.ts` constraint pattern | pattern | WGS-84 geo-point primitive |
| sourceeval DAG topology (gather→evaluate→fold→detect-drift) | pattern | our scoring sub-DAG |
| `Provenance.activityQuads` + `Provenance.Iri.from` (PROV-O, SHA-256 IRI) | port | enrichment provenance emission |
| `BackoffWaitNode` + `RetryPolicyRegistry` + `computeBackoffMs` | port / use | retry loops around LLM nodes |
| `ClassifyAndRouteNode` (transient/permanent routing) | pattern | reject/retry classification |

### Drilldown (noocodec `leftovers/drilldown` — owned, zero runtime deps)

| Source | Status | Becomes |
| --- | --- | --- |
| `modules/analyzer.ts` (DataAnalyzer) | copy | grouping-order discovery |
| `modules/grouper.ts` (HierarchicalGrouper) | copy | drilldown tree (campaign→creative→page→offer) |
| `modules/matchers.ts` (matcherHandlers) | copy | CIDR/semver/date/range bucketing |
| `modules/rules.ts` (RulesProcessor) | copy | explicit/auto bucket rules + flatten-to-rows |

### Graph + semantic + LLM (noocodec-bot, HammerTime, Dagonizer adapters — owned)

| Source | Status | Becomes |
| --- | --- | --- |
| `@noocodec/bot-graph` `TieredGraphStore` | use | data/provenance/identity graphs (already a dep) |
| `@noocodec/bot-sparql` `SparqlBuilder` | use | parameterized drilldown/evidence queries |
| HammerTime `vectorSinkSubscriber` / `buildSemanticIndex` / `SemanticStore` / `embeddingText` / `hybridSearch` / `embedInputHash` | port | real-time semantic layer |
| `dagonizer-embedder-transformers` / `-web-llm` | use | in-browser embedding (~384-dim) |
| `dagonizer-adapter-gemini-nano` / `-web-llm` | use | in-browser forced-tool LLM |
| resume-generator Resumatic compose→validate→retry | pattern | cheap-gated classify + retry shape |

### Map UI (worldmonitor — third-party AGPL)

| Source | Status | Becomes |
| --- | --- | --- |
| worldmonitor visualization / panels / basemap config | **ref** | reproduce the look on deck.gl + maplibre (no code copied) |

---

### Identity, model-detection, classify & reification (newly sourced)

| Source | Status | Becomes |
| --- | --- | --- |
| `@studnicky/json` `Hash.value` / `StructuralHash` | use | structural hash for deterministic IRIs (browser-safe FNV-1a, key-order-independent) |
| json-tology `Skolemize.hash` / `iriFor` on `toQuads` | use | mint `urn:leadography:<kind>:<hash-of-required-fields>` |
| noocodec `@noocodec/schema-json` `SchemaValidator.classify` + `JsonSchemaRegistry` | copy/port | `detect-model` structural coin-sorter |
| Dagonizer `DecisionNode` / `LlmDispatchNode` (`@studnicky/dagonizer/patterns`) | port + extend | the forced-tool LLM classify node base |
| shortslop `EntityCandidateIndex` + `InMemoryVecStore` | port | secondary (vector) reification candidates |
| shortslop `Correlation.assert` + `CorefConfig` + confidence-by-strategy table | port | RDF-star `owl:sameAs` edges with confidence |

## 2. Greenfield — what we author (does not exist anywhere)

### Ontology & canonical schema
- `src/ontology/LeadographyIris.ts` — IRI authority.
- The ontology over all 12 vendor models (classes, predicates, `equivalentTo` /
  `x-jt-predicate` bindings to `schema:` / `prov:` / `geo:`), published via `jt.toTbox()`.
- Canonical entities **rewritten** to standard (composition, enums, explicit nulls,
  named primitives): `SpendEntity … PostbackEntity`, `CampaignEntity` (rewrite the
  existing stubs), `QualityEntity` (new). Named-primitive enum/nullable schemas.

### Platform adapters (×12 owned modules: Meta, Google, TikTok, Taboola, Everflow, TUNE, CAKE, RedTrack, HubSpot, HighLevel, Klaviyo, Mailchimp)
Each platform is a first-class owned module under `src/adapters/<platform>/`:
- a per-platform field-map table (`sourceFieldName → canonical predicate IRI`),
- a per-platform json-schema used by the coin-sort `detect-model`,
- a per-platform `Transform` decode/encode edge-guard codec.

### DAG nodes (authored against the cartographer pattern, for our domain)
- `identify-format`, `decompress-or-skip`, `detect-model`, per-model normalizers,
  `enrich-geo` (bidirectional), `enrich-localtime`, `resolve-join-keys`,
  `reify-entities`, `validate-canonical` (SHACL), `emit-data-graph`,
  `emit-provenance-graph`, `vector-sink` subscriber, and the `score-record` nodes.
- `GeoSegmentMetrics` + the `segment-fold` gather.

### LLM-assisted layer
- The forced-tool classify nodes **extend Dagonizer `DecisionNode`** (port); ours is the
  gating / caching / provenance wrapper + `decodeChoice` / `routeFor`, not a node from
  scratch.
- Six forced-tool output schemas: ModelDetection, ColumnMappingProposal, EnumMapping,
  PlaceResolution, EntitySameAs, FieldExtraction.
- `reify-entities`: **primary** = deterministic IRI (no edge, via `Hash`); **secondary**
  = vector candidates (port shortslop `EntityCandidateIndex`) → confidence-annotated
  `owl:sameAs` (port `Correlation.assert`).

### Scoring (media-buying math — greenfield)
- CPL, RPC, revenue-per-lead, approved-lead rate, valid-contact rate, unsubscribe rate,
  complaint risk, delayed-value ratio, estimated margin, contamination score — as
  calculation nodes.
- The traffic-quality composite wiring around the ported shortslop dimensions.

### Geo & normalization (greenfield)
- `countryCentroids` — **derived at build time** by pure math from the geo module's
  geohash-4 → country table (decode each cell to its centre → group by country →
  average); not an external table (`REQ-ENR-3`). Approximate is correct for `inferred`.
- Bidirectional geo-enrichment node (text→place→coord, with provided/derived/inferred
  provenance).
- An `Intl`-based currency/number locale normalization module (parse "1.234,56" vs
  "1,234.56", currency symbols), modelled on the TZ module with hardcoded IANA-style
  math, used inside the decode edge-guards. Live FX conversion is out of scope
  → [FUTURE](./FUTURE.md).

### Semantic
- `embeddingText` renderer (per record / entity).
- In-memory cosine vector index (`Float32Array` matrix + brute-force kNN).
- Hybrid-search fusion (cosine ⊕ keyword arm).

### Front-end (entire React SPA — greenfield)
- App shell + panel layout; panels: upload, schema-map, filters, tuning, demo-data,
  rejected-rows, pockets, evidence, drilldown, **ask-your-data**.
- `LeadoMap` (deck.gl `HeatmapLayer`/`H3HexagonLayer`/`ScatterplotLayer`/`TripsLayer`
  + `flyTo`/highlight) on maplibre + PMTiles.
- Zustand stores (ingest, aggregate, view, evidence, reject, tuning).
- Web Worker entry + worker↔UI message protocol (`FRONTEND` RT-3).
- Evidence-block composition + LLM narration (RAG-over-evidence) template.

### Mock data + demo
- 12-platform mock generators producing **chaotic, downloadable, non-normalized**
  exports (the 4 existing ones pre-normalize and feed the DAG — rewrite + add 8).
- Download mechanism (Blob) + sample-dataset loader.

### Build / infra
- Vite SPA config; browser `tsconfig` (`lib: dom`); GitHub Pages config (`base`,
  `404.html`, `.nojekyll`).
- `THIRD-PARTY-LICENSES` / `NOTICES` file.

---

## 3. Gaps — modules / decisions not yet pinned (answers "what might we be missing")

Most of the original gaps are now **resolved** by a verified source or a decision; the
few that remain are bounded.

| Gap | Status / resolution |
| --- | --- |
| Browser CSV parser | **Resolved — `papaparse`** (added to `package.json`). Replaces `ParseCsvNode`'s Node `fs` path. |
| Model detection ("coin-sorter") | **Resolved — noocodec `@noocodec/schema-json` `SchemaValidator.classify`** (AJV structural coin-sort over per-vendor json-schemas; `passCount > 1` = ambiguous). Copy/port. Wire-format (csv/json/gzip) is a trivial extension/content sniff, not a separate sniffer module. |
| Decompression | **Resolved — gzip via native `DecompressionStream`**. zip deferred → [FUTURE](./FUTURE.md). |
| Keyword/FTS arm (hybrid search) | **Resolved — `minisearch`** (added) as the keyword arm; fuse with cosine. |
| Vector index | **Resolved — port shortslop `InMemoryVecStore`** + `EntityCandidateIndex` for the demo; `sqlite-vec` persistence → [FUTURE](./FUTURE.md). |
| FE / pipeline deps | **Resolved — added to `package.json`** (papaparse, dagonizer store-indexeddb / executor-web / embedder-transformers / adapter-gemini-nano / -web-llm, bot-sparql, react, zustand, deck.gl stack, maplibre, protomaps, pmtiles, minisearch, vite). |
| In-browser graph (n3 / Comunica) | **De-risked.** n3 + IndexedDB in-browser is **proven** (Dagonizer **archivist**: Vite + n3 `MemoryStore` + `IndexedDbStore` snapshots, named graphs incl. provenance). Comunica-SPARQL is *not* wired in the archivist (it uses n3's own basic-graph-pattern matching) — so either confirm the Comunica browser bundle for `TieredGraphStore.oneTier`, or follow the archivist's lighter n3-store + targeted-query pattern and swap Comunica in only if richer queries are needed. No longer a blocking risk. |
| **Identity conflict** | **Resolved — impossible by construction.** Deterministic IRI `urn:leadography:<kind>:<Hash.value(requiredFields)>` via `@studnicky/json` `Hash` (FNV-1a, key-order-independent, browser-safe) + json-tology `Skolemize.hash` as the `iriFor` on `toQuads`. Same data → same IRI; structurally identical records coincide with no edge. |
| **LLM classify node** | **Resolved — exists.** Extend Dagonizer **`DecisionNode`** (`@studnicky/dagonizer/patterns`; `ScalarNode → LlmDispatchNode → DecisionNode`); attach `outputSchema { variant: 'schema' }` in `composeRequest`. Do **not** author `LlmClassifyNode` from scratch — only the six output schemas + decode/route are ours. |
| Reification (secondary) | **Resolved — port shortslop** `EntityCandidateIndex` (cosine, has an `InMemoryVecStore`) + `Correlation.assert` (RDF-star `owl:sameAs` + confidence / reliability / matchStrategy annotations) + `CorefConfig` threshold bands (auto ≥ 0.97, ambiguous [0.80, 0.97) → LLM disambiguation, below → none). |
| Centroids | **Resolved — derive by pure math** at build time from the geo module's geohash-4 → country table (decode each cell to its centre, group by country, average). No external table; approximate is correct for an `inferred` fallback. (No geojson exists in the geo module — the geohash table is the source.) |
| Currency / number locale | **Resolved (greenfield module).** Build a small `Intl`-based parse/normalize module modelled on the TZ module with hardcoded IANA-style math; live FX conversion → [FUTURE](./FUTURE.md). |
| Test strategy | **Resolved — see §6 Testing.** |
| OPFS snapshot wiring · web-llm model choice | Minor, open ([FRONTEND](./FRONTEND.md) §10). |
| In-browser LLM / embedding cost-latency | Bounded by gating + classify-distinct-sets + caching + off-critical-path embed; confirm with a perf check during the LLM phase. |

---

## 4. Direction clarity — is "what to copy and how" clear? (answers Q3)

**Crisp (named module + path + verbatim/port + usage)** — these can be handed to an
implementer as-is: the cartographer `geo/` module, the shortslop stimulus math +
`scoreBandTier` + `Provenance` + retry nodes, the noocodec drilldown modules, the
squashage induction modules, the quadrascope encode internals, the `patterns-flow`
nodes, the embedder/adapter packages, `TieredGraphStore`. (§1 rows marked **copy** /
**use**.)

**Pattern-level (clear intent + named reference, but we author the code)** — the ingest
DAG nodes (cartographer topology), the `segment-fold` gather, the vendor normalizers,
the LLM classify/reify nodes, and the entire front-end. Direction on *what* and *why*
is settled; the code is ours to write against the pattern. (§1 rows marked **port** /
**pattern**, plus §2.)

**Underspecified (the §3 gaps)** — the browser parser/sniffer/decompress/FTS/vector-scale
libraries, the test strategy, identity-conflict policy, and the `bot-graph`-in-browser
viability check. These need a decision or a spike before their phase.

**Verdict:** the *reuse* direction is clear and sourced; the *greenfield* scope is
enumerated; the open risk is concentrated in a few unpinned browser libraries and one
viability check (`bot-graph`/Comunica in-browser). None blocks starting at the
foundation.

---

## 5. Suggested build order (substrate-first)

Phase status is tracked in [STATUS](./STATUS.md).

1. **Tooling** — **done** (strict tsconfig / eslint / json-tology).
2. **Foundation** — **done** (3 gaps in [STATUS](./STATUS.md)): `LeadographyIris.ts` + ontology +
   strict entities/primitives + the pure liftables (shortslop math, noocodec drilldown, quadrascope
   internals, cartographer `geo/`). *Open:* squashage induction not ported; deterministic record
   IRIs (REQ-ONT-6) not wired; TBox not yet published.
3. **Pipeline spine** — **done**: 12 vendor adapters in `src/adapters/`, the 26 §9 nodes across
   `src/nodes/{detection,normalize,enrich,graphio,score}/`, streaming scatter/gather/fold in
   `src/orchestration/`; `src/ingestion/` deleted.
4. **Scoring** — **done** (gap noted): `src/scoring/` has Metrics / SourceEvaluator / TrafficQuality;
   the Kalman / cplDeviation signals are being wired into the composite.
5. **Graph + semantic** — **partial**: `TieredGraphStore.oneTier` + N3/Comunica, provenance and
   correlation quad builders, and the in-memory vector index are **built**; `embeddingText`, hybrid
   search, the `vector-sink` subscriber, and `threeTier` remain.
6. **LLM layer** — **done** (runtime gap): `src/llm/` has ClassifyNode + Decode + Route + the six schemas;
   in-browser adapter stubbed headless.
7. **Front-end** — **partial**: shell + S1–S7 panels + LeadoMap + stores + worker protocol scaffolded;
   live wiring to `src/orchestration/worker.ts` is Wave 5.
8. **Demo** — **done**: schema-driven chaotic generators (12 platforms) + `Generators` API; the
   browser download + sample loader are part of the front-end demo-data panel (Stream A).

Each phase: copy the liftables first, author the greenfield against the pattern, then
bring the whole phase to green under the strict toolchain before the next.

## 6. Testing

Light by design. **Behavioural API tests only — never internals.** Tests are written as
**regression tests, after a module is complete and ported**, never ahead of it.

- **Scenario runners.** Minimize the surface: one runner per module iterates an explicit
  case set — **happy / edge / error** — over the module's *public* API and asserts
  observable behaviour (inputs → outputs / emitted quads / routed output port).
- **No internal tests.** Private helpers, intermediate state, and implementation details
  are not tested — only the contract.
- **What gets a runner.** Ported pure math (scoring, `Hash`, geohash/centroid); the
  per-vendor decode edge-guard codecs (valid / malformed / missing rows); the coin-sort
  `detect-model`; the deterministic-IRI minter (same input → same IRI; different required
  fields → different IRI); and one end-to-end ingest scenario (upload → pockets) as the
  top-level regression.
- **Out of scope.** No coverage targets, no internal unit sprawl, no pre-completion tests.

## 7. Folder structure

Organized by function (domain modules · dags · orchestrators), not by provenance —
ported code is colocated in its functional home and brought to standard, after which it
is simply our code.

```
src/
  ontology/        # LeadographyIris + ontology assembly + jt.toTbox() publish
  entities/        # json-tology canonical schemas
    primitives/    # named primitive schemas (enums, nullable)
  domain/          # behaviour-bearing wrappers over entities
  adapters/<platform>/  # owned per-platform ingest module: json-schema (coin-sort) · fieldMap · codec
  — domain modules —
  geo/             # ported geo decoder (GeohashTzMap…) + centroid + bidirectional enrich
  dimensions/      # ported geohash/h3 encoders + time bucketers
  time/            # local-time + Intl currency/number normalization
  scoring/         # internal/ (ported stimulus math) + greenfield metrics + composite
  drilldown/       # ported drilldown (analyzer/grouper/matchers/rules)
  coinsort/        # ported schema-json coin-sorter + squashage induction (detect-model)
  graph/           # ported N3 store (bot-graph parts) + named graphs + provenance + IRI minting
  semantic/        # embeddingText + vector index (ported vec store) + hybrid search + reify
  llm/             # DecisionNode subclasses + the six output schemas
  nodes/enrich/    # enrichment nodes: geo-reverse / localtime / join-keys (lives under src/nodes/)
  — dags —
  dags/            # DAG definitions
    nodes/         # node implementations (identify-format, detect-model, decode, enrich-*, reify, emit-*, vector-sink)
    state/         # DAG state types
    services/      # service bag (graphStore, vecStore, llm, embedder, config)
  — orchestrators —
  orchestration/   # composition root: Dagonizer instance, node/DAG registration, worker entry, runner
  generators/      # chaotic mock generators + download
  app/             # React SPA (later phase)
```

### Port waves (sprout-and-swap; build stays green at every step)

- **Wave 1 — additive pure liftables** (no `bot-*` dependency, all new files): `geo/`,
  `dimensions/`, `scoring/internal/`, `drilldown/`, `coinsort/`.
- **Wave 2 — graph port + swap**: port the bot-graph N3 path → `graph/`, retarget the
  existing `@noocodec/bot-graph` / `bot-logger` imports, then **remove the `bot-*` `file:`
  deps** (the no-`file:`-deps requirement). bot-sparql deferred (write SPARQL strings
  first). bot-logger → swap to `@studnicky/logger`.
- **Wave 3 — provenance/correlation + semantic**: port shortslop `Provenance`,
  `EntityCandidateIndex` + `InMemoryVecStore` + `Correlation` → `graph/` + `semantic/`.
- **Wave 4+ — greenfield**: ontology, entities rewrite, vendor adapters, DAG nodes, LLM
  (`DecisionNode` subclasses), enrichment, generators, app.
