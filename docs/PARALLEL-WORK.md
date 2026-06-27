# Leadography — Execution DAG (dispatch · correct · continue)

> The remaining work as a **dependency DAG of dispatchable nodes**. Each node is one
> agent brief: a disjoint file set, explicit dependencies, a goal, and acceptance criteria.
> Nodes with no edge between them run **in parallel**; an edge means "must land and pass
> review first". The open tickets are in [STATUS](./STATUS.md); requirements are in
> [PRD](./PRD.md), [TRD](./TRD.md), [FRONTEND](./FRONTEND.md).
>
> Current theme: **contents and settings, not layout.** Make every algorithm configurable
> and FE-exposed, recalculated through the FSM against stored data, and self-describing via
> json-schema `description`/`examples`.

## The loop

For each wave: **dispatch** every ready node (disjoint → one agent each, in a single batch),
**review** at the wave boundary (Opus reads the diffs and runs the whole-tree gate — never
trusts the agent's summary), **correct** by re-dispatching any node that failed review with a
sharper brief, **continue** to the next wave only when the current wave is green. A node whose
dependencies are all `done` is *ready*; dispatch it as soon as its wave opens.

## Definition of Done — every node

A node passes review only when **all** hold (in addition to its node-specific acceptance):

1. **Owned files only** — it touched nothing outside its file set; siblings in the same wave were untouched.
2. **Type-clean** — `npx tsc --noEmit` adds **zero** errors attributable to the node's files.
3. **Lint-clean** — `npx eslint <owned paths> --max-warnings=0` exits 0; no `eslint-disable` / `@ts-ignore` / `as any`.
4. **Behaviorally tested** — a `tests/unit/<module>.test.ts` runner over the module's **public** API passes (happy / edge / error; no internal tests).
5. **Sprout, not break** — the tree still compiles; superseded code is retired only by the node that owns the swap, after the replacement is green.

## DAG

```
Wave A (parallel, disjoint)        Wave B (shared core)     Wave C (parallel)         Wave D (parallel, disjoint)         Wave E
─────────────────────────         ──────────────────       ─────────────────         ───────────────────────────         ──────
A1 annotate-entities ─┐                                  ┌─ C1 fsm-recalc ─┐
A2 annotate-llm-schemas├─────────► B1 config-schema ─────┤                 ├────────► D1..D6 functional gaps ──────────► E1 explainer-llm
                       │                                  └─ C2 schema-introspect ┘
                       └──────────────────────────────────────────────────┘
```

## Wave A — annotation (parallel; disjoint files)

- **A1 annotate-entities** — owns `src/entities/**`, `src/schemas/blocks.ts`, and the
  derived/analysis schemas. Add per-schema + per-field `description` to
  `Spend/Click/Lead/Postback/Quality/Campaign` and to `TrafficSegment`,
  `TrafficPocketScore`, `Recommendation`, `DataGap`. Descriptions explain the field to a
  media buyer. (T2.1, T2.2) **AC:** every property of every entity/derived schema has a
  `description`; entity-level `description` present; tests assert presence.
- **A2 annotate-llm-schemas** — owns `src/llm/schemas/**`. Add per-schema + per-field
  `description` **and** json-schema `examples` to the six forced-tool schemas. (T2.3)
  **AC:** each schema has a schema-level description, every field described, ≥1 `examples`
  entry; each round-trips through `jt.instantiate`.

## Wave B — config schema (shared core; single agent, sequential)

- **B1 config-schema** — owns `src/schemas/config/**` (new `ConfigEntity`) and updates
  the algorithm sites to source knobs from it (`StageConfig`, scoring nodes,
  `SegmentFoldGather`, coreference bands, `llmConfidenceThreshold`). One json-schema with
  named-primitive ranges, defaults equal to current behavior, and a `description` per
  field. (T1.1) **AC:** no algorithm reads a hardcoded constant not sourced from config;
  defaults preserve current output; gate green. Shared core — **one agent**, not parallel.

## Wave C — wiring (parallel after B1; disjoint)

- **C1 fsm-recalc** — owns `src/app/machine/**` and the worker recalc handler. Add a
  `SET_CONFIG` event path (superseding the narrow `SET_WEIGHTS`/`RETUNE`) that flows
  config deltas to the worker, which re-derives outputs **from stored data without
  re-ingest** (re-score / re-tier / re-rank; re-fold from graph only when required). Pure
  FSM dispatch, no callbacks. (T1.2, T1.3) **AC:** any knob change updates
  map/pockets/insights from stored state; no re-read; logger shows the recalc.
- **C2 schema-introspect** — owns a new introspection utility + its FE read. Expose each
  entity/config field's label + `description` (+ `examples`) sourced from the registered
  schemas at runtime. (T2.4) **AC:** the FE can list any field's schema-sourced
  description; depends on A + B1.

## Wave D — functional gaps (parallel; disjoint; content/behavior, not layout)

- **D1 provenance-affordances** — worker query + FE read of provided/derived/inferred per
  field from the provenance graph. (T4.1)
- **D2 data-gap-warnings** — low-sample-size flags + missing-surface warnings (e.g. no
  postback file). (T4.2)
- **D3 map-content** — `src/app/map/**`: inferred-geo rendered distinctly (MAP-2),
  local-time scrubber (MAP-3), `TripsLayer` click→lead motion. Behavior only; styling
  deferred. (T4.3)
- **D4 llm-client-retry** — `src/orchestration/IngestDag.ts` + `src/llm/**`: real
  in-browser classify client (or documented noop degradation) + `BackoffWaitNode`/
  `RetryPolicyRegistry` retry loop (REQ-LLM-11). (T4.4)
- **D5 readme** — add *why this problem* + *next-stage vision*. (T4.5)
- **D6 deploy-verify** — confirm the Pages workflow is green and the hosted URL serves the
  current app. (T4.6)

## Wave E — explainer LLM

- **E1 explainer-llm** — study `Dagonizer/examples/the-archivist` (T3.1), then wire an
  in-browser explainer that answers "what does this setting/tool do?" from the schema
  descriptions/examples (Wave A + C2) and the code itself, degrading to raw descriptions
  with no backend. (T3.2) **AC:** with a backend, a setting question returns an
  explanation grounded in its `description`; with none, the description shows verbatim.

## Shared contracts (bind to these; change only by agreement)

- **Canonical entity shapes** — `src/entities/**`; A1 may add `description`/`examples` but
  must not change field names/types (adapters, nodes, scoring bind to them).
- **Config schema** — `ConfigEntity` (B1) is the single knob authority; C1/C2/D nodes bind
  to it. Changing it re-reviews all dependents.
- **Worker ⇄ UI message protocol** — `src/app/worker/protocol.ts`; C1/D nodes extend it
  additively (new message types use `type` discriminators, never `kind`).
- **Aggregate / pocket / view shapes** — `GeoSegmentMetrics`, pocket, view selection;
  recalc (C1) and map (D3) bind to these.

## Coordination rules

- **Disjoint ownership.** Edit only your node's file set. `package.json` / `tsconfig.json` /
  `eslint.config.mjs` are toolchain — request changes, don't edit across nodes.
- **Sprout beside, don't break.** Add new files next to the old; the tree compiles at every
  step. Only the node owning a swap removes live code, and only after the replacement is green.
- **Shared core is sequential.** The config schema (B1) is one agent; parallel edits to a
  shared compilation unit corrupt each other.
- **Review at every wave boundary.** A node that widened its blast radius is verified across
  all affected modules before the next wave dispatches.
- **No `kind` discriminators.** Use `type`/`category` or a domain-informative name.
