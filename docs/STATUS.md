# Leadography — Build Status

> Single source of truth for build progress against the plan set ([PRD](./PRD.md) ·
> [TRD](./TRD.md) · [ARCHITECTURE](./ARCHITECTURE.md) · [INGEST-PIPELINE](./INGEST-PIPELINE.md) ·
> [GRAPH-STORE](./GRAPH-STORE.md) · [FRONTEND](./FRONTEND.md) · [BUILD-PLAN](./BUILD-PLAN.md) ·
> [PARALLEL-WORK](./PARALLEL-WORK.md)). Reconciled from a full-tree audit. The whole tree
> type-checks (`tsc --noEmit` clean) and the generator suite passes (`generators.test.ts` 22,
> `generators-values.test.ts` 10).

## Build order — phase status ([BUILD-PLAN](./BUILD-PLAN.md) §5)

| Phase | Status | Note |
| --- | --- | --- |
| 1. Tooling | **done** | strict tsconfig (maximal), full `@studnicky/eslint-config`, deps installed |
| 2. Foundation | **done** (3 gaps) | IRI authority, primitives, blocks, entities, strict registry, TBox object — see gaps below |
| 3. Pipeline spine (§9 DAG) | **not started** | no DAG nodes; only the obsolete `src/ingestion/` stub |
| 4. Scoring (greenfield metrics) | **not started** | ported stimulus internals exist; CPL/RPC/margin/composite do not |
| 5. Graph + semantic | **partial** | store + provenance + correlation + vector index done; embedding/hybrid/vector-sink wiring + `threeTier` missing |
| 6. LLM layer | **not started** | no `DecisionNode` subclasses, output schemas, retry, or adapter wiring |
| 7. Front-end (SPA) | **not started** | `src/app/` absent; FE deps installed |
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
- **LLM layer** (`src/llm/`) — `DecisionNode` subclasses, the 6 forced-tool output schemas
  (ModelDetection, ColumnMappingProposal, EnumMapping, PlaceResolution, EntitySameAs,
  FieldExtraction), retry nodes (`BackoffWaitNode`/`RetryPolicyRegistry`), gemini-nano / web-llm wiring.
- **Orchestration** (`src/orchestration/`) — composition root, Dagonizer instance + node/DAG
  registration, Web-Worker entry, runner.
- **Graph production tier** — `TieredGraphStore.threeTier` (warm/cold) and the record-level IRI minter.
- **Front-end / Stream A** (`src/app/`) — app shell, panels S1–S7 (upload, schema-map, filters,
  tuning, demo-data, rejected-rows, pockets, evidence, drilldown, ask-your-data), `LeadoMap`
  (deck.gl + maplibre + PMTiles), Zustand stores, Web-Worker entry + worker↔UI protocol.
- **Build / infra** — `vite.config.ts`, `tsconfig.app.json` (`lib: dom`), `index.html`,
  `404.html`, `.nojekyll`, `THIRD-PARTY-LICENSES`/`NOTICES`, and `package.json` `dev`/`build`/`test`
  scripts (the `test` script is still the failing stub).
- **Tests** — behavioral runners exist only for the generators; geo, dimensions, scoring, coinsort,
  drilldown, graph, semantic, ontology/entities have none (BUILD-PLAN §6 expects them post-completion).

## Obsolete — to retire

- **`src/ingestion/`** — the superseded prototype (`IngestionPipeline` 2-node DAG, `ParseCsvNode`
  using `node:fs`, `NormalizeRowNode` 4-platform if-chain, `IngestGraphNode` minting IRIs from
  `Date.now()`), shipped with committed `.js`/`.d.ts`. Retire when the §9 nodes land; it is the only
  code still touching the runner, so it cannot be deleted before its replacement exists.
- **Committed build output in `src/`** — emitted `.js`/`.d.ts`/`.map` under `src/schemas/` and
  `src/domain/`. Belongs in a `dist/`, not the source tree.
- **`src/domain/`** — class wrappers (`Spend/Click/Lead/Postback/Campaign`) not in the [BUILD-PLAN](./BUILD-PLAN.md)
  §7 folder structure; likely pre-rewrite. Confirm intent before removing.
- **Empty placeholder dirs** — `src/nodes/`, `src/services/` (created, no files).
- **Stale config** — `eslint.config.mjs` ignores `demo-mock-data/**`, a directory that no longer exists.
