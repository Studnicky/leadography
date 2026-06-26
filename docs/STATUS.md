# Leadography — Build Status

> Single source of truth for build progress against the plan set ([PRD](./PRD.md) ·
> [TRD](./TRD.md) · [ARCHITECTURE](./ARCHITECTURE.md) · [INGEST-PIPELINE](./INGEST-PIPELINE.md) ·
> [GRAPH-STORE](./GRAPH-STORE.md) · [FRONTEND](./FRONTEND.md) · [BUILD-PLAN](./BUILD-PLAN.md) ·
> [PARALLEL-WORK](./PARALLEL-WORK.md)). Reconciled from a full-tree audit. The whole tree
> type-checks (`tsc --noEmit` clean) and the generator suite passes (`generators.test.ts` 22,
> `generators-values.test.ts` 10).

## Build order — phase status ([BUILD-PLAN](./BUILD-PLAN.md) §5)

Orchestration DAG waves 1–4 ([PARALLEL-WORK](./PARALLEL-WORK.md)) are complete and merged
to `main`. The whole tree type-checks (node + browser) and 335 behavioral tests pass,
including the end-to-end ingest regression (generate bundle → stream through the DAG →
quads in the data graph + bounded `GeoSegmentMetrics` fold + planted findings recovered +
rejects captured).

| Phase | Status | Note |
| --- | --- | --- |
| 1. Tooling | **done** | strict tsconfig (maximal), full `@studnicky/eslint-config`, deps installed |
| 2. Foundation | **done** | IRI authority + deterministic record IRI mint + TBox publish; primitives, blocks, entities, strict registry. (Minor: `additionalProperties:false` on the 5 blocks.) |
| 3. Pipeline spine (§9 DAG) | **done** | 12 vendor adapters + the 26 §9 DAG nodes + the streaming scatter/gather/fold orchestration; obsolete `src/ingestion/` stub retired |
| 4. Scoring (greenfield metrics) | **done** | CPL/RPC/margin/contamination + traffic-quality composite + `SourceEvaluator`, folded bounded into `GeoSegmentMetrics` |
| 5. Graph + semantic | **done** (one prod gap) | store + provenance + correlation + vector index + embeddingText + hybrid + vector-sink wired; `threeTier` warm/cold tier remains |
| 6. LLM layer | **done** (runtime gap) | the six forced-tool schemas + decode/route + `ClassifyNode` (extends `DecisionNode`); fallback out-ports wired; in-browser WebGPU/Gemini-Nano adapter is stubbed headless |
| 7. Front-end (SPA) | **partial** | shell, panels S1–S7, `LeadoMap`, Zustand stores, worker protocol scaffolded; live-pipeline wiring is Wave 5 |
| 8. Demo (generators) | **done** | 12 schema-driven generators + public API + tests; static mock data retired |

## Done

- **Foundation / Stream C core** — `src/ontology/LeadographyIris.ts` (single IRI authority),
  `src/schemas/primitives.ts` (58 named primitives, all enums/ranges/formats), `blocks.ts`
  (5 shared composition blocks), the 6 canonical entities (`Spend/Click/Lead/Postback/Quality/Campaign`,
  all `FromSchema` + `validate` guard + `allOf` block composition, explicit nulls, no `as any`),
  the strict `JsonTology.create` registry (all 7 §1.3 flags exact), the assembled `LeadographyTbox`
  object, and `LeadographySources` (12 platforms as `prov:Agent`). REQ-ONT-4/5, REQ-SCHEMA-1..7 met.
- **Wave-1 ports** — `src/geo/` (GeohashTzMap, CoordTimezone, LocaleTimezone, CountryLocale,
  CallingCode + data), `src/dimensions/` (Geohash, H3, Time encoders), `src/scoring/internal/`
  (PatternOfLife, Kalman, Trend, Disagreement, scoreBandTier, config), `src/drilldown/`
  (analyzer/grouper/matchers/rules), `src/coinsort/` (`SchemaValidator.classify` + `JsonSchemaRegistry`).
- **Wave-2 graph** — `src/graph/` `TieredGraphStore.oneTier` over `N3StoreAdapter` (Comunica
  SPARQL select/ask/construct/update), named-graph layout, `GraphMutex`, `SparqlResultsCodec`.
- **Wave-3 semantic building blocks** — `src/semantic/` `EntityCandidateIndex`, `InMemoryVecStore`
  (cosine kNN), `ProvenanceEntity.activityQuads` (PROV-O), `CorrelationEntity.assert` (RDF-star
  `owl:sameAs` + Admiralty annotations), `CorrelationWrite`.
- **Generators / Stream B** — `src/generators/` 12 faithful per-vendor chaotic exports at
  configurable count, the json-schema-faker value engine (`Values` + `FieldSchemas`, clamped from
  the canonical primitives, deterministic seed bridge), `Registry` + `Generators` public API,
  two behavioral test suites. Static mock data (`demo-mock-data/`, `scripts/mock-data/`) retired.

## Gaps inside "done" areas

- **REQ-ONT-1 leak** — `src/semantic/CorrelationEntity.ts` and `ProvenanceEntity.ts` construct
  `urn:leadography:` literals (`correlationAssertion`, `provenanceActivity`, `graph:inferred`,
  `graph:dead-letter`, `provenance:merge:*`) not declared in `LeadographyIris`. Hoist them.
- **REQ-ONT-6 not wired** — record-level deterministic IRI minting (`Hash.value(requiredFields)`
  via `Skolemize.hash`/`iriFor` on `toQuads`) is absent; only activity IRIs hash (FNV-1a, spec
  asks SHA-256). No call site mints `urn:leadography:<kind>:<hash>`.
- **TBox not published** — `LeadographyTbox` object exists but nothing calls `.jsonLdObject()` /
  loads it into the TBox named graph at startup.
- **`additionalProperties: false`** absent on the 5 plain blocks (only `CampaignEntity` has it).

## Remaining work (not started)

- **Platform adapters ×12** (`src/adapters/<platform>/`) — per-vendor field-map (`vendorField →
  canonical predicate IRI`), per-vendor json-schema for the coin-sort `detect-model`, and the
  `Transform.create` decode/encode codec. (The `src/generators/platforms/` files are test-data
  emitters, not adapters.)
- **The §9 ingest DAG** — every node is unbuilt (`src/nodes/` is empty): `identify-format`,
  `decompress-or-skip`, `route-format`, `parse-{csv|json|ndjson}`, `detect-model`,
  `normalize-<model>`, `decode-edge-guard`, `project-quads`, `enrich-geo`, `enrich-localtime`,
  `resolve-join-keys`, `reify-entities`, `validate-canonical`, `emit-data-graph`,
  `emit-provenance-graph`, `vector-sink`, `segment-fold` — plus the scatter/gather wiring.
- **Enrichment + time** — `src/enrichment/` nodes (geo bidirectional, local-time, currency) and
  `src/time/` (Intl currency/number normalization). Prerequisites missing: geo **country→coord**
  reverse direction and `src/geo/data/countryCentroids.json` (REQ-ENR-2/3).
- **Scoring greenfield** — CPL, RPC, revenue-per-lead, approved-lead rate, valid-contact rate,
  margin, contamination, and the traffic-quality composite; plus the shortslop `SourceEvaluator`
  and bounded-history helper ports.
- **Coinsort induction** — squashage `ShapeObservationAccumulator`, `SchemaInducer`, and the
  Jaccard property-fingerprint (unknown-CSV path).
- **Semantic wiring** — `embeddingText` renderer, `embedInputHash` incremental guard, hybrid
  (cosine ⊕ keyword) search, and a real in-browser embedder adapter; `vector-sink` subscriber.
Waves 1–4 (the items formerly listed here — adapters, the §9 DAG, enrichment + time, scoring,
coinsort induction, semantic wiring, the LLM schema layer, and the orchestration root) are
**built and merged**. What remains is Wave 5 and post-contest hardening:

- **Front-end live wiring / Stream A Wave 5** (`src/app/`) — the shell, panels S1–S7, `LeadoMap`,
  Zustand stores, and worker protocol are scaffolded against a mock streaming worker; replace it
  with the real `src/orchestration/worker.ts` so the map populates from live ingest, and add the
  rejected-rows + ask-your-data live surfaces.
- **LLM runtime adapter** — the in-browser Gemini-Nano / WebGPU embedder+LLM is stubbed headless;
  wire the real `dagonizer-adapter-gemini-nano` / `-web-llm` for the gated fallback at runtime.
- **Graph production tier** — `TieredGraphStore.threeTier` (warm/cold).
- **Retry nodes** — wrap the LLM nodes in the `BackoffWaitNode`/`RetryPolicyRegistry` loop (REQ-LLM-11).
- **Tests for the ported modules** — geo, dimensions, drilldown, graph, ontology/entities still lack
  behavioral runners (BUILD-PLAN §6); the pipeline + generators + scoring + nodes are covered.

## Obsolete — to retire

- **`src/ingestion/`** — **retired.** The superseded 4-platform stub is deleted; the live ingest
  path is `src/orchestration/` + `src/nodes/`. Emitted `.js`/`.d.ts` build output is now gitignored.
- **`src/domain/`** — class wrappers (`Spend/Click/Lead/Postback/Campaign`) not in the [BUILD-PLAN](./BUILD-PLAN.md)
  §7 folder structure; likely pre-rewrite, unused by the pipeline. Confirm intent before removing.
- **Stale config** — `eslint.config.mjs` ignores `demo-mock-data/**`, a directory that no longer exists.
