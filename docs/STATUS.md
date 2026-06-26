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

- **Scoring signals dormant** — `Kalman`/`PatternOfLife`/`Trend` are ported and correct but no
  node calls them; `TrafficQuality` runs a simplified additive composite and `SegmentFoldGather`
  passes `cadenceScore`/`conversionCoherence` as `null`. The [TRD](./TRD.md) composite
  (`spikeScore` contamination, `cplDeviation` monetization) is not yet wired. (Remaining-work item 3.)
- **Embedder stubbed in the runner** — `src/orchestration/Services.ts` wires `StubEmbedder`
  (zero vectors), so `VectorSinkNode` and reification's vector arm are blind until
  `TransformersEmbedder` is used in the browser worker. (Remaining-work item 4.)
- **`additionalProperties: false`** absent on the 5 plain blocks (only `CampaignEntity` has it).

## Remaining work — the path to the live demo

Waves 1–4 (adapters, the §9 DAG, enrichment + time, scoring, coinsort induction, semantic wiring,
the LLM schema layer, and the orchestration root) are **built and merged**. The end-to-end ingest
runs headless. What remains is **Wave 5 — make the demo real** (the contest is judged on a live,
hosted demo) plus correctness fixes and post-contest hardening, in priority order:

1. **Wire the real pipeline to the UI (Wave 5).** `src/app/` drives a mock `WorkerBridge`; replace
   it with the real `src/orchestration/worker.ts` so a dropped/generated file streams through the
   live DAG and the map + pocket list populate. Resolve pocket coordinates from the record
   enrichment (the worker currently posts `lat:0,lng:0`).
2. **Evidence pane from real data.** A `query` handler in the worker reads the folded
   `GeoSegmentMetrics` bucket for a pocket and returns a deterministic evidence block (inputs,
   sample size, confidence, threshold) → `PocketsPanel`/`EvidencePanel`.
3. **Activate the deterministic scoring signals.** `Kalman`/`PatternOfLife`/`Trend` are implemented
   but never called; wire `spikeScore` (contamination) and `cplDeviation` (monetization) into the
   `TrafficQuality` composite so it matches the [TRD](./TRD.md) formula, fed from a bounded
   per-bucket series in `SegmentFoldGather`.
4. **Ask-your-data end-to-end.** Swap `StubEmbedder` for `TransformersEmbedder` in the browser
   worker, pass `onQuery` to `AskPanel`, and add a worker handler that runs `HybridSearch` over the
   populated vector index → map fly-to/highlight.
5. **Drilldown wired.** Project a pocket's records through `HierarchicalGrouper`
   (`campaign→creative→page→offer`) into `DrilldownPanel`.
6. **Deploy to GitHub Pages.** `vite` `base`, `404.html`/`.nojekyll`, and a `.github/workflows`
   build→Pages action → the required hosted URL.
7. **LLM fallback + disambiguation nodes.** The `detect-model` and `reify` ambiguous/unknown ports
   route to a real `ClassifyNode` (forced-tool) instead of dropping; wrap LLM nodes in the
   `BackoffWaitNode`/`RetryPolicyRegistry` retry loop (REQ-LLM-11).
8. **Confidence + data-gap warnings** (low sample size, missing-surface e.g. no postback file).
9. **Post-contest:** `TieredGraphStore.threeTier`; in-browser Gemini-Nano/web-llm narration adapter;
   behavioral test runners for the remaining ported modules (geo, dimensions, drilldown, graph,
   ontology/entities).

## Obsolete — to retire

- **`src/ingestion/` and `src/domain/`** — **retired.** Both superseded directories are deleted;
  the live ingest path is `src/orchestration/` + `src/nodes/` + `src/entities/`. `tsc` is
  `noEmit` (typecheck only) so no build output lands in `src/`; the app bundle is built to `dist/`.
- **Stale config** — `eslint.config.mjs` ignores `demo-mock-data/**`, a directory that no longer exists.
