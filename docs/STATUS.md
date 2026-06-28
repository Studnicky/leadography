# Leadography — Remaining Work

> Ticket board for work **not yet done**. Completed work is removed from this file —
> git history is the record. The substrate (ontology, schemas, entities, 12 adapters,
> the §9 ingest DAG, streaming scatter/gather/bounded fold, scoring with active
> `spikeScore`/`cplDeviation` signals, `oneTier` graph + provenance + correlation,
> `InMemoryVecStore` + real `TransformersEmbedder` + `HybridSearch`, the 6 LLM
> tool-call schemas, the pure-FSM front end driving a real worker, and the end-to-end
> browser ingest) is built and green: `tsc` 0, eslint clean, 581 tests, `vite build`
> green, demo runs in-browser (load → reify → embed → map populates).
>
> **Contents and settings are delivered.** Every algorithm knob is sourced from the
> canonical `ConfigEntity` schema; `SET_CONFIG` flows deltas through the FSM to the worker,
> which re-derives outputs from already-stored data without re-ingesting; `StageConfig`
> and the scoring nodes read live config, not module constants. Entities, the derived
> analysis schemas (`TrafficSegment`/`TrafficPocketScore`/`Recommendation`/`DataGap`), and
> the six LLM tool-call schemas are fully `description`-annotated (LLM schemas also carry
> `examples`); the `TuningPanel` generates its controls and help text from
> `SchemaIntrospect.configFields()`, so the settings UI never drifts from the schema.
>
> Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) · [ARCHITECTURE](./ARCHITECTURE.md) ·
> [INGEST-PIPELINE](./INGEST-PIPELINE.md) · [GRAPH-STORE](./GRAPH-STORE.md) ·
> [FRONTEND](./FRONTEND.md) · [ARCHIVIST-FINDING](./ARCHIVIST-FINDING.md) (explainer wiring) ·
> [PARALLEL-WORK](./PARALLEL-WORK.md) (execution DAG) · [FUTURE](./FUTURE.md) (deferred).

**Not in scope yet: layout, CSS, visual design.** Prove the contents and settings work
first.

---

## Track 3 — Explainer LLM integration

- **T3.2 — Wire the in-browser explainer.** Add `ExplainResultNode` after `score-record`
  in the ingest DAG (per [ARCHIVIST-FINDING](./ARCHIVIST-FINDING.md)): a forced-schema
  `ExplainResult` (headline + findings + recommendation), an `explainResult(context,
  signal?)` method on `DagServices.LlmServiceInterface`, and a `src/llm/explainerPrompts.ts`
  directive module. The node feeds the LLM the run's `GeoSegmentMetrics` plus
  `SchemaIntrospect.fields()`-derived descriptions so prose stays synced to the schema;
  it posts an `explain:result` worker message. In-browser only, degrades gracefully to the
  raw schema descriptions when no LLM backend is present. **AC:** with a backend, asking
  about a setting or a result returns an explanation grounded in its `description`; with
  none, the description is shown verbatim.

## Track 4 — Remaining functional gaps (content/behavior, not layout)

- **T4.1 — Provenance affordances.** Surface provided/derived/inferred per field from
  the provenance graph (data is emitted; the FE doesn't read it yet). **AC:** a record's
  enriched fields report their provenance category via a worker query.
- **T4.2 — Data-gap warnings.** Low-sample-size pockets labelled (not hidden);
  missing-surface warnings (e.g. no postback file uploaded). The `DataGap` schema exists;
  wire the worker to emit gaps against it and the FE to render them. **AC:** ingesting only
  ad data raises an explicit "no downstream value data" gap; low-confidence pockets carry a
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
