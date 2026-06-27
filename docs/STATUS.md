# Leadography — Remaining Work

> Ticket board for work **not yet done**. Completed work is removed from this file —
> git history is the record. The substrate (ontology, schemas, entities, 12 adapters,
> the §9 ingest DAG, streaming scatter/gather/bounded fold, scoring with active
> `spikeScore`/`cplDeviation` signals, `oneTier` graph + provenance + correlation,
> `InMemoryVecStore` + real `TransformersEmbedder` + `HybridSearch`, the 6 LLM
> tool-call schemas, the pure-FSM front end driving a real worker, and the end-to-end
> browser ingest) is built and green: `tsc` 0, eslint clean, 427 tests, `vite build`
> green, demo runs in-browser (load → reify → embed → map populates).
>
> Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) · [ARCHITECTURE](./ARCHITECTURE.md) ·
> [INGEST-PIPELINE](./INGEST-PIPELINE.md) · [GRAPH-STORE](./GRAPH-STORE.md) ·
> [FRONTEND](./FRONTEND.md) · [PARALLEL-WORK](./PARALLEL-WORK.md) (execution DAG) ·
> [FUTURE](./FUTURE.md) (post-contest, deferred).

The current theme is **contents and settings, not layout**. The tool must explain
itself ("understand in 5 minutes"): every algorithm knob is configurable, exposed to
the front end, recalculated through the state machine against already-stored data, and
described in-schema so the UI and the explainer LLM stay in sync with the code.

**Not in scope yet: layout, CSS, visual design.** Prove the contents and settings work
first.

---

## Track 1 — Configurable algorithms (settings exposed to the FE)

Every algorithm that determines an output is driven by a single, FE-exposed config
object. Today only scoring weights + tier thresholds are tunable (`SET_WEIGHTS` /
`RETUNE` → worker `retune`). Generalize that seed to all knobs.

- **T1.1 — Canonical config schema.** One json-schema (`src/schemas/config/*` or
  `ConfigEntity`) covering every knob: dimension weights; `scoreBandTier` floors
  (scale/watch/poison); scoring sub-config (`bucketMs`, `bucketCount`, `cvThreshold`,
  `driftSigma`, `minBaselineSamples`, `baselineMax`, Kalman `spikeScore` band);
  coreference bands (auto ≥ 0.97, ambiguous floor); `llmConfidenceThreshold`; geo
  precision; `StageConfig` (recordClamp / batchSize / concurrency). Each field is a
  named primitive with an explicit range and a default. **AC:** no algorithm reads a
  hardcoded constant that isn't sourced from this config; defaults match current
  behavior; `tsc`/eslint/tests green.
- **T1.2 — Recalc-on-change through the FSM.** A `SET_CONFIG` event path (superseding
  the narrow `SET_WEIGHTS`) flows config deltas to the worker, which **re-derives
  outputs from already-stored data** (re-score the bounded fold / re-tier / re-rank;
  re-fold from the graph only when a knob requires it) **without re-ingesting**. **AC:**
  changing any knob updates the map + pockets + insights from stored state; no file is
  re-read; the path is pure FSM dispatch (no callbacks).
- **T1.3 — Config surfaced to the worker pipeline.** `StageConfig.resolve()` and the
  scoring nodes take the live config (not module constants). **AC:** a knob change is
  observable in the next recalc via the logger timeline.

## Track 2 — Self-describing entities & schemas ("understand in 5 minutes")

Drive every settings/help affordance and every explanation from json-schema
`description` (per-schema and per-field) so UI and prose never drift from the code.
`primitives.ts` is already annotated (62 descriptions); entities and LLM schemas are not.

- **T2.1 — Annotate canonical entities.** Add per-schema and per-field `description` to
  all of `Spend/Click/Lead/Postback/Quality/Campaign` (currently 0 field descriptions).
  **AC:** every property of every entity has a `description`; descriptions explain what
  the field means to a media buyer, not the type.
- **T2.2 — Annotate derived/analysis schemas.** `TrafficSegment`, `TrafficPocketScore`,
  `Recommendation`, `DataGap`, and the config schema (T1.1) fully described. **AC:** as
  T2.1.
- **T2.3 — Annotate + exemplify the LLM tool-call schemas.** The six forced-tool
  schemas (`ModelDetection`, `ColumnMappingProposal`, `EnumMapping`, `PlaceResolution`,
  `EntitySameAs`, `FieldExtraction`) get per-schema/per-field `description` **and**
  `examples` (json-schema `examples`) to improve tool-call output. **AC:** each schema
  has a schema-level description, every field described, ≥1 representative `examples`
  entry per schema; round-trips through `jt.instantiate`.
- **T2.4 — Schema-introspection surface.** A utility that reads descriptions/examples
  from the registered schemas and exposes them to the FE (so settings controls and help
  text are generated from the schema, single-source). **AC:** the FE can list, for any
  entity/config field, its label + description sourced from the schema at runtime.

## Track 3 — Explainer LLM integration

- **T3.1 — Assess the archivist example.** Study `Dagonizer/examples/the-archivist`;
  determine whether its explainer is properly wired and what to lift. **AC:** a short
  written finding on the wiring pattern to reuse.
- **T3.2 — Wire the in-browser explainer.** An explainer that answers "what does this
  setting do?" and "what does this tool do?" from (a) the schema descriptions/examples
  (Track 2) and (b) the code itself. In-browser only, degrades gracefully to showing the
  raw schema descriptions when no LLM backend is present. **AC:** with a backend,
  asking about a setting returns an explanation grounded in its `description`; with none,
  the description is shown verbatim.

## Track 4 — Remaining functional gaps (content/behavior, not layout)

- **T4.1 — Provenance affordances.** Surface provided/derived/inferred per field from
  the provenance graph (data is emitted; the FE doesn't read it yet). **AC:** a record's
  enriched fields report their provenance kind via a worker query.
- **T4.2 — Data-gap warnings.** Low-sample-size pockets labelled (not hidden);
  missing-surface warnings (e.g. no postback file uploaded). **AC:** ingesting only ad
  data raises an explicit "no downstream value data" gap; low-confidence pockets carry a
  confidence flag.
- **T4.3 — Map content gaps.** Inferred-geo rendered distinctly from precise geo
  (MAP-2); local-time scrubber re-aggregating by pocket-local hour (MAP-3); `TripsLayer`
  click→lead motion. Content/behavior only — styling deferred. **AC:** inferred-centroid
  pockets are visually distinguishable; scrubbing a daypart re-aggregates.
- **T4.4 — LLM fallback client + retry.** Replace `NoopLlmClient` with a real in-browser
  classify client (or keep noop with documented graceful degradation); wrap LLM nodes in
  the `BackoffWaitNode`/`RetryPolicyRegistry` loop (REQ-LLM-11). **AC:** an
  unknown-model upload routes to a real classify attempt; malformed tool output retries.
- **T4.5 — README.** Add the two missing CHALLENGE-required sections: *why this problem*
  and *next-stage vision* (the *what* and demo sections exist). **AC:** README addresses
  all three.
- **T4.6 — Verify the live deploy.** `.github/workflows/pages.yml` + `base` + `404.html`
  + `.nojekyll` exist; confirm the Pages build is green and the hosted URL serves the
  current app. **AC:** a working public demo URL.

---

## Post-contest (deferred — see [FUTURE](./FUTURE.md))

`TieredGraphStore.threeTier`; persistent `sqlite-vec`; direct platform/postback
connectors; anomaly alerting + Slack/Discord; XLSX import; live FX; resumable
large-import HITL; multi-session persistence; behavioral test runners for the remaining
ported modules (geo, dimensions, drilldown, graph, ontology/entities).
