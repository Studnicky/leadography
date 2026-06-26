# Leadography — Orchestration DAG (dispatch · correct · continue)

> The remaining build as a **dependency DAG of dispatchable nodes**. Each node is one
> agent brief: a disjoint file set, explicit dependencies, a goal, and acceptance criteria.
> Nodes with no edge between them run **in parallel**; an edge means "must land and pass
> review first". Live status of the whole tree is in [STATUS](./STATUS.md); requirements are
> in [INGEST-PIPELINE](./INGEST-PIPELINE.md), [GRAPH-STORE](./GRAPH-STORE.md),
> [FRONTEND](./FRONTEND.md), [BUILD-PLAN](./BUILD-PLAN.md).

## The loop

For each wave: **dispatch** every ready node (disjoint → one agent each, in a single batch),
**review** at the wave boundary (Opus reads the diffs and runs the whole-tree gate — never
trusts the agent's summary), **correct** by re-dispatching any node that failed review with a
sharper brief, **continue** to the next wave only when the current wave is green. A node whose
dependencies are all `done` is *ready*; dispatch it as soon as its wave opens.

## Definition of Done — every node

A node passes review only when **all** hold (in addition to its node-specific acceptance):

1. **Owned files only** — it touched nothing outside its file set; siblings in the same wave were untouched.
2. **Type-clean** — `npx tsc --noEmit -p tsconfig.json` adds **zero** errors attributable to the node's files.
3. **Lint-clean** — `npx eslint <owned paths> --max-warnings=0` exits 0; no `eslint-disable` / `@ts-ignore` / `as any`.
4. **Behaviorally tested** — a `tests/unit/<module>.test.ts` runner over the module's **public** API passes (`npx tsx --test …`), per [BUILD-PLAN](./BUILD-PLAN.md) §6 (happy / edge / error; no internal tests).
5. **Sprout, not break** — the tree still compiles; superseded code is retired only by the node that owns the swap, after the replacement is green.

**Waves 1–4 are built and merged to `main`** — the tree type-checks and 335 tests pass; only Wave 5 remains.

## DAG

```mermaid
graph TD
  subgraph DONE
    FND[foundation: iris/entities/schemas]
    PORT[wave-1 ports: geo/dim/scoring-int/drilldown/coinsort]
    GR[graph: TieredGraphStore.oneTier]
    SEMC[semantic core: vec/provenance/correlation]
    GEN[generators]
    ADP[W1-A adapters x12]
    ENR[W1-B enrich substrate: geo-reverse/centroids/time]
    IND[W1-C coinsort induction]
    SCO[W1-D scoring metrics + SourceEvaluator]
    ONT[W1-E ontology-finish: IRI consts/mint/TBox publish]
    INF[W1-F build infra: vite/tsconfig.app/pages/scripts]
    LLM[W1-G llm layer: DecisionNode/6 schemas/retry]
    FE[W1-H frontend shell: app/stores/LeadoMap/panels]
    SEMW[W2-A semantic wiring: hoist/embeddingText/hybrid/embedder]
    DC[W2-B dag-contracts: state + service-bag]
    NDET[W3-1 nodes: detection]
    NNORM[W3-2 nodes: detect-model/normalize/decode/project]
    NENR[W3-3 nodes: enrich-geo/localtime/join-keys]
    NEMIT[W3-4 nodes: reify/validate/emit-data/emit-prov/vector-sink]
    NSCORE[W3-5 nodes: score-record + segment-fold]
    ORCH[W4-A orchestration: compose/register/worker/runner]
    RETIRE[W4-B retire src/ingestion stub]
  end

  FND --> ADP
  PORT --> ADP
  PORT --> ENR
  PORT --> IND
  PORT --> SCO
  FND --> ONT
  GR --> ONT
  FND --> LLM
  INF --> FE

  ONT --> SEMW
  SEMC --> SEMW
  ADP --> DC
  ENR --> DC
  SCO --> DC
  ONT --> DC

  DC --> NDET
  DC --> NNORM
  ADP --> NNORM
  DC --> NENR
  ENR --> NENR
  DC --> NEMIT
  ONT --> NEMIT
  SEMW --> NEMIT
  DC --> NSCORE
  SCO --> NSCORE

  NDET --> ORCH
  NNORM --> ORCH
  NENR --> ORCH
  NEMIT --> ORCH
  NSCORE --> ORCH
  LLM --> ORCH
  ORCH --> RETIRE
  ORCH --> FEI[W5 frontend integration + e2e]
  FE --> FEI
```

## Wave 1 — independent foundations (all parallel; disjoint dirs)

| Node | Owns (disjoint) | Depends | Goal | Acceptance (beyond DoD) |
| --- | --- | --- | --- | --- |
| **W1-A adapters** | `src/adapters/<platform>/**` (×12) | done: entities, coinsort | Per vendor: a coin-sort **json-schema**, a **field-map** (`vendorField → canonical predicate IRI`, REQ-ONT-3), and a `Transform.create` **decode/encode codec** (REQ-NORM-1/2/4). | `SchemaValidator.classify` over the 12 schemas disambiguates each vendor's real export (use a generator sample per platform); `passCount===1` per known sample; decode of a malformed row null-marks/rejects, never throws. Parallelize ×3 sub-agents by category (ad / affiliate / crm-esp). |
| **W1-B enrich-substrate** | `src/geo/**` (additive), `src/time/**` (new) | done: geo, dimensions | Geo **country/locale → coordinate** reverse path + `src/geo/data/countryCentroids.json` derived at build time from the geohash-4 table (REQ-ENR-2/3); `src/time/` Intl currency/number locale parse/normalize module. | `1.234,56`/`1,234.56`/`$1,234` all parse to `1234.56`; a country-only row gains a centroid coord tagged `inferred`; centroids file regenerates deterministically from the geo table. |
| **W1-C coinsort-induction** | `src/coinsort/induction/**` (new only) | done: coinsort core | Port squashage `ShapeObservationAccumulator`, `SchemaInducer`, and the Jaccard property-fingerprint (unknown-CSV path). | Given N rows of an unseen shape, induces a candidate schema; fingerprint Jaccard ranks the right vendor highest on a generator sample. Do not edit existing `src/coinsort/` files. |
| **W1-D scoring-metrics** | `src/scoring/**` (new outside `internal/`) | done: scoring/internal, entities | Greenfield media-buying metrics (CPL, RPC, revenue-per-lead, approved-lead rate, valid-contact rate, margin, contamination) + the traffic-quality **composite** over the ported stimulus math; port shortslop `SourceEvaluator` + bounded-history helpers. | Pure functions over canonical entity arrays; a known fixture yields hand-checked CPL/RPC/margin; composite tiers via `scoreBandTier`. |
| **W1-E ontology-finish** | `src/ontology/**`, `src/graph/IriMint.ts` (new) | done: foundation, graph | Add the missing IRI consts to `LeadographyIris` (`correlationAssertion`, `provenanceActivity`, `graph:inferred`, `graph:dead-letter`, `provenance:merge:*`); a **deterministic record IRI minter** `urn:leadography:<kind>:<Hash.value(requiredFields)>` (REQ-ONT-6) wired as `iriFor`/`Skolemize.hash`; **publish** the TBox (`LeadographyTbox.jsonLdObject()` load). Does NOT edit `src/semantic/*` (W2-A consumes the new consts). | Same required-field input ⇒ same IRI; different required fields ⇒ different IRI; no `Date.now()`/random in IRIs; TBox load is callable and idempotent. |
| **W1-F build-infra** | `vite.config.ts`, `tsconfig.app.json`, `index.html`, `404.html`, `.nojekyll`, `THIRD-PARTY-LICENSES`, `package.json` (scripts only) | none | SPA build entry + browser `tsconfig.app.json` (`lib: dom`, does not touch root tsconfig) + GitHub Pages config + `dev`/`build`/`preview`/`test` npm scripts (wire the existing test runners). | `npm run build` produces a static bundle; `npm test` runs both existing runners; `tsc -p tsconfig.app.json` clean on an empty app entry. Toolchain files — coordinate before editing. |
| **W1-G llm-layer** | `src/llm/**` | done: entities, dagonizer patterns | `DecisionNode` subclasses (gating/caching/provenance wrapper + `decodeChoice`/`routeFor`) + the **six** forced-tool output schemas (ModelDetection, ColumnMappingProposal, EnumMapping, PlaceResolution, EntitySameAs, FieldExtraction) + retry nodes (`BackoffWaitNode`/`RetryPolicyRegistry`). Built standalone; wired into the DAG at W4-A. | Each schema round-trips through `jt.instantiate` (REQ-LLM-3); a stubbed adapter returning an out-of-schema tool-call routes to a captured reject, never throws; empty `tool_calls` is a valid decline (REQ-LLM-4). |
| **W1-H frontend-shell** | `src/app/**` | **W1-F** | App shell + panel layout (S1–S7), Zustand store skeletons, `LeadoMap` (deck.gl over maplibre + PMTiles), worker-entry stub — binds to the §Contracts shapes; uses a mock worker until the pipeline lands. *Largest stream; spans waves.* | Builds and renders under `tsconfig.app.json`; panels mount; `LeadoMap` shows the basemap; stores type-check against the documented shapes. No AGPL worldmonitor code. |

## Wave 2 — bind to Wave 1 (parallel; disjoint)

| Node | Owns | Depends | Goal | Acceptance |
| --- | --- | --- | --- | --- |
| **W2-A semantic-wiring** | `src/semantic/**` | W1-E, done: semantic core | Hoist the stray `urn:leadography:` literals to `LeadographyIris` (REQ-ONT-1); `embeddingText` renderer (REQ-EMBED-2, states inferred fields as inferred); `embedInputHash` incremental guard (REQ-EMBED-4); hybrid (cosine ⊕ keyword/minisearch) search; an in-browser embedder adapter (`dagonizer-embedder-transformers`). | No `urn:leadography:` literal outside `LeadographyIris`; identical `embeddingText` ⇒ skipped re-embed; hybrid query returns ranked hits over a fixture index. |
| **W2-B dag-contracts** | `src/dags/state/**`, `src/dags/services/**` | W1-A, W1-B, W1-D, W1-E | The **shared core**: DAG state types + the service-bag interfaces (`graphStore`, `vecStore`, `llm`, `embedder`, `coinsort`, `config`) every node binds to. **One agent, no parallel** (every node depends on this shape). | The service-bag interface names each Wave-3 node's dependencies; state types cover the §9 row/source/segment shapes; compiles against the real `graph`/`semantic`/`scoring`/`adapters` symbols. |

## Wave 3 — the §9 ingest DAG nodes (all parallel after W2-B; disjoint node subdirs)

Every node is a Dagonizer node binding to the W2-B contracts. Reject-on-any-stage is captured, never dropped (REQ-DAG-1); browser-safe, no `node:fs` (REQ-DAG-2).

| Node | Owns | Also depends | Nodes to author | Acceptance |
| --- | --- | --- | --- | --- |
| **W3-1 detection** | `src/nodes/detection/**` | — | `identify-format`, `decompress-or-skip`, `route-format`, `parse-csv`/`parse-json`/`parse-ndjson` | Magic-bytes/MIME sniff routes csv/json/ndjson/gz/unknown; gzip via `DecompressionStream`; unknown → captured reject; parsers stream from a `Blob`. |
| **W3-2 normalize** | `src/nodes/normalize/**` | W1-A | `detect-model` (coin-sort), per-model `normalize-<model>`, `decode-edge-guard`, `project-quads` | A generator sample for each of the 12 vendors detects to the right model and projects canonical quads via `jt.toQuads`; ambiguous/unknown routes to the LLM-fallback port (wired at W4). |
| **W3-3 enrich** | `src/nodes/enrich/**` | W1-B | `enrich-geo` (bidirectional), `enrich-localtime`, `resolve-join-keys`, currency normalize | Coords→tz/country and country→centroid both fire with `provided`/`derived`/`inferred` tags; local hour/weekday derived from IANA zone; unresolved stays `null`. |
| **W3-4 reify-emit** | `src/nodes/graphio/**` | W1-E, W2-A, done: semantic core | `reify-entities`, `validate-canonical` (SHACL), `emit-data-graph`, `emit-provenance-graph`, `vector-sink` | Data quads → `urn:leadography:graph:data`, PROV-O → `…:provenance` (REQ-GRAPH-1/2); structurally-identical rows coincide on one IRI; SHACL rejects route to captured; `vector-sink` fires off `entity:settled`, off the critical path. |
| **W3-5 score-fold** | `src/nodes/score/**` | W1-D | `score-record` nodes, `segment-fold` gather, `GeoSegmentMetrics` | Bounded O(1) fold into live `GeoSegmentMetrics`; the 3 generator-planted findings surface in the folded aggregates from an end-to-end run. |

## Wave 4 — integration

| Node | Owns | Depends | Goal | Acceptance |
| --- | --- | --- | --- | --- |
| **W4-A orchestration** | `src/orchestration/**` | all W3, W1-G | Composition root: a Dagonizer instance, node/DAG registration, the `ingest-upload` scatter→gather topology + `normalize-<model>` sub-DAGs + the score pass, the LLM fallback branches wired into detection/mapping/enum/geo/reify, the Web-Worker entry + runner, `IndexedDbCheckpointStore`. | One uploaded generator file runs end-to-end (upload → quads → enriched → scored → folded) in a worker; rejects are captured and inspectable; deterministic re-run. |
| **W4-B retire-stub** | `src/ingestion/` deleted | W4-A | Superseded stub retired; live path is `src/orchestration/` + `src/nodes/`. | **Done.** Tree compiles; 335 tests pass; no import dangles. |

## Wave 5 — front-end integration + e2e

| Node | Owns | Depends | Goal | Acceptance |
| --- | --- | --- | --- | --- |
| **W5 frontend-integration** | `src/app/**` (worker wiring) | W4-A, W1-H | Replace the mock worker with the real `src/orchestration` worker; stream accepted rows to the map/stores live; rejected-rows inspector; ask-your-data over the semantic index. | The top-level e2e regression: generate a bundle → ingest in the worker → the map populates and the 3 findings are visible in the UI surfaces. |

## Shared contracts (bind to these; change only by agreement)

The seams where nodes meet — keep stable or announce:

- **Canonical entity shapes** — `SpendEntity … QualityEntity`, `CampaignEntity` (built, `src/entities/`). Adapters, nodes, and scoring bind to these field names.
- **DAG state + service-bag** — `src/dags/state/**` + `src/dags/services/**` (W2-B). Every Wave-3 node binds to these; the shared core, changed only with a re-review of all dependents.
- **Aggregate / pocket / view shapes** — `GeoSegmentMetrics`, pocket, `viewStore` selection ([GRAPH-STORE](./GRAPH-STORE.md) §1, [FRONTEND](./FRONTEND.md) §4). W3-5 and the front-end bind to these.
- **Worker ⇄ UI message protocol** — [FRONTEND](./FRONTEND.md) RT-3. W1-H/W5 and W4-A bind to these.
- **Platform export shapes** — the generators' real-vendor outputs ([INGESTION-RESEARCH](./INGESTION-RESEARCH.md)); adapters' coin-sort schemas are validated against them.
- **Named graphs + IRI minter** — `LeadographyIris.{data,provenance,identity,tbox}Graph` + the W1-E record IRI minter. W3-4 binds to these.

## Coordination rules

- **Disjoint ownership.** Edit only your node's file set; never a sibling's. `package.json` / `tsconfig.json` / `eslint.config.mjs` are toolchain (W1-F coordinates dep/script additions; other nodes request, don't edit).
- **Sprout beside, don't break.** Add new files next to the old; the tree must compile at every step. The orchestrator swap (W4-A) and stub retirement (W4-B) are the only nodes that remove live code, and only after the replacement is green.
- **Shared core is sequential.** The DAG contracts (W2-B) are one agent; parallel edits to a shared compilation unit corrupt each other.
- **Review at every wave boundary.** A node that widened its blast radius beyond its brief is verified across all affected modules before the next wave dispatches.
- **Contract changes ripple.** Changing a §Contracts shape requires announcing it and re-reviewing every dependent node.
