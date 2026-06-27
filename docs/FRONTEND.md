# Leadography — Front-End (remaining)

> The shell, the pure-FSM runtime, the worker bridge, the map with tier-coloured
> pockets, and the S1/S2/S5/S6/S7 surfaces are built — git records them. What remains
> here is the binding runtime constraints that still govern, and the FE work not yet
> done. Open tickets: [STATUS](./STATUS.md); execution DAG: [PARALLEL-WORK](./PARALLEL-WORK.md).
>
> **Layout, CSS, and visual design are deferred.** Current focus is contents and
> settings: make the algorithm config FE-exposed and recalculated through the FSM, and
> make every field self-describing from its schema.

## Binding runtime constraints (still govern all FE work)

- **[RT-1] Pure-static, zero backend.** GitHub Pages target. Every layer is
  browser-capable: Dagonizer ingest, `TieredGraphStore.oneTier` (N3 + Comunica),
  deck.gl, and the LLM. No serverless functions, no API keys, no origin server.
- **[RT-2] Pipeline runs in a Web Worker.** The worker owns the graph store, the vector
  index, and the bounded fold; it streams delta messages to the main thread. The UI
  never writes to the store.
- **[RT-3] Pure FSM, no callbacks.** Every interaction is a deterministic bus dispatch
  through the state machine (`src/app/machine`), so events can be cleanly forwarded to
  different sources. No ad-hoc callbacks.
- **[RT-4] Worker ⇄ UI protocol.** `src/app/worker/protocol.ts`. Discriminate messages
  on `type` (never `kind`). New surfaces extend it additively.
- **[RT-5] In-browser LLM only, graceful degradation.** Chrome built-in Prompt API →
  WebGPU `web-llm` → deterministic output with no narration. Narration is always a
  presentation layer over already-computed evidence; the product never depends on it and
  never calls an origin. No `SharedArrayBuffer` (no COOP/COEP) — standard Web Workers.
- **[RT-6] Browser build.** `tsconfig.app.json` (`dom` lib, `react-jsx`). No `node:fs` in
  any browser-reachable module — uploads stream from `File`/`Blob`. Basemap is MapLibre's
  hosted style (no API key, no third-party tiles).
- **[RT-7] Recalc from stored data.** A settings change re-derives outputs from the
  worker's already-stored fold/graph — never a re-ingest.

## Remaining FE requirements

### Settings & self-description (current focus)

- **[FE-CFG-1] Schema-driven controls.** Settings controls are generated from the config
  schema ([STATUS](./STATUS.md) T1.1/T2.4): each knob's label, range, default, and help
  text come from its json-schema `description` — never hardcoded — so UI and code never
  drift. A knob change dispatches `SET_CONFIG` (FSM) → worker recalc ([RT-7]).
- **[FE-CFG-2] Field help from schema.** Any entity/config field can show its
  schema-sourced `description` (and `examples` for LLM-facing schemas) as an inline
  explanation. This is the "understand in 5 minutes" surface.
- **[FE-CFG-3] Explainer.** A surface that answers "what does this setting/tool do?" via
  the in-browser explainer ([STATUS](./STATUS.md) T3), grounded in the schema
  descriptions and the code; degrades to the raw description with no backend.

### Provenance & confidence

- **[PROV-UI-1] Provenance affordances.** Every enriched field reports provided /
  derived / inferred (from the provenance graph); inferred values are never presented as
  hard fact.
- **[PROV-UI-2] Inferred geo at its fidelity.** Inferred-centroid records aggregate to a
  country/region cell, rendered distinctly — not as a precise pin (MAP-2).
- **[PROV-UI-3] Data-gap warnings.** Missing surfaces (e.g. no postback file) and
  low-sample-size pockets are labelled prominently, never silently dropped.

### Map content (behavior, not styling)

- **[MAP-2] Inferred-geo distinct** — aggregate inferred geo to region cells, visually
  separable from provided geo.
- **[MAP-3] Local-time scrubber** — operate in each pocket's local time; scrubbing a
  daypart re-aggregates pockets by local hour.
- **[MAP-TRIPS] Click→lead motion** — `TripsLayer` for click→lead flow.

## Deferred (not now)

Layout, CSS, visual design, the operator-shell rail arrangement, and the time-of-day
visual polish — all after contents and settings are proven. Post-contest FE items are in
[FUTURE](./FUTURE.md).
