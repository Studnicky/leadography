# Leadography — Execution DAG (dispatch · correct · continue)

> The remaining work as a **dependency DAG of dispatchable nodes**. Each node is one
> agent brief: a disjoint file set, explicit dependencies, a goal, and acceptance criteria.
> Nodes with no edge between them run **in parallel**; an edge means "must land and pass
> review first". The open tickets are in [STATUS](./STATUS.md); requirements are in
> [PRD](./PRD.md), [TRD](./TRD.md), [FRONTEND](./FRONTEND.md).
>
> Waves A–E are **complete**. Data-gap warnings, the local-time/date scrubbers,
> `TripsLayer`, and the real LLM-provider path are delivered in the current tree.
> Current open work: browser-bundle warnings, fresh live-browser verification,
> document consistency, and deploy.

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

## Current finish DAG

```
F1 bundle warnings ─┐
F2 docs consistency ├────► F3 live browser verification ─────► F4 deploy
```

- **F1 bundle warnings.** Resolve or explicitly document the current production-build
  warnings: `SqliteVecStore.ts` Node-module imports in the browser bundle, luma/deck
  circular dependency, mixed import style for `StreamDownload.ts`, and oversized chunks.
- **F2 docs consistency.** Keep `STATUS.md`, `AUDIT-FINDINGS.md`, `AUDIT.md`,
  `TRD.md`, `FRONTEND.md`, `ARCHITECTURE.md`, `REMEDIATION.md`, and `GRAPH-STORE.md`
  aligned to the working tree.
- **F3 live browser verification.** Drive a fresh app session through ingest, map 2D,
  globe, graph, Ask, Myrm, drilldown, filters, sorting, visualization controls, and
  reload behavior.
- **F4 deploy.** Publish once the local gate and live verification are green and the
  repository remote/Pages settings are available.

## Historical DAG

```
Wave A (done)       Wave B (done)        Wave C (done)          Wave D (done)           Wave E (done)
─────────────      ──────────────       ──────────────         ─────────────────        ────────────────────
A1 annotate ─┐                        ┌─ C1 fsm-recalc ─┐
A2 llm-annot ├────► B1 config-schema ─┤                 ├────► D1..D6 gaps ──────────► E1 myrm
             │                        └─ C2 schema-intr ┘
             └────────────────────────────────────────────────────────────────────────┘
```

## Wave A — annotation (done)

- **A1 annotate-entities** — all entity/derived-analysis schemas carry per-field
  `description`. `Spend/Click/Lead/Postback/Quality/Campaign`, `TrafficSegment`,
  `TrafficPocketScore`, `Recommendation`, `DataGap` — fully annotated.
- **A2 annotate-llm-schemas** — six forced-tool schemas carry `description` and
  `examples`; each round-trips through `jt.instantiate`.

## Wave B — config schema (done)

- **B1 config-schema** — `ConfigEntity` is the single knob authority (`signals`,
  `tierThresholds`, `sourceEval`, identity/coref, llm, performance, `vectorCollection`),
  each field `description`-annotated. `StageConfig`, scoring nodes, and
  `SegmentFoldGather` source all knobs from live config.

## Wave C — wiring (done)

- **C1 fsm-recalc** — `SET_CONFIG` flows config deltas through the FSM to the worker,
  which re-derives outputs from already-stored data without re-ingest.
- **C2 schema-introspect** — `SchemaIntrospect.configFields()` exposes each field's
  label, `description`, and `examples` at runtime; `TuningPanel` generates controls from
  it.

## Wave D — functional gaps (done)

- **D1 provenance-affordances (done)** — `geoType` (`derived`/`inferred`) is
  real; `PocketCoord` prefers geohash-4 cell over country centroid; inferred pockets
  render distinctly.
- **D2 data-gap-warnings (done)** — `DataGapPanel` renders per-pocket gaps and global
  warnings.
- **D3 map-content (done)** — inferred geo, drilldown-owned date-range filtering,
  date-window overlays, and `TripsLayer` are implemented.
- **D4 llm-client-retry (done)** — `LlmProvider` resolves configured backends and wraps
  the adapter path in resilient execution, with deterministic fallback.
- **D5 readme (done)** — all three CHALLENGE sections present.
- **D6 deploy (blocked)** — Pages assets exist and local build is green; deploy is
  blocked on git remote.

## Wave E — Myrm conversational agent (done)

- **E1 myrm (delivered)** — `src/myrm/` + `src/app/myrm/` implement the bounded ReAct
  loop (`MyrmStep`: thought → action → observe) over `MyrmCapabilities` (14 query +
  26 command capabilities). UI-equivalent commands route through `MyrmActions` into
  `AppEvents` and preserve active drilldown scope/config/grouping; Myrm-only
  scratchpad readers are guarded SPARQL composition, structured graph query,
  lineage, and schema/config introspection. `MyrmPanel` is the chat surface; the
  agent is built and lint-clean. **AC:** a plain-language question about a pocket or
  setting returns a grounded response; with no LLM backend the agent degrades to a
  deterministic top-pocket summary.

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
