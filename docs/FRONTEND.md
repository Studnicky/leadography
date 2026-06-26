# Leadography — Front-End Design

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [INGEST-PIPELINE](./INGEST-PIPELINE.md) ·
> [GRAPH-STORE](./GRAPH-STORE.md)). This document plans the map-first operator UI: the
> runtime architecture, shell, map, state model, surfaces, and the inferred/unspoken
> requirements drawn from a full review of the doc set.

## 0. Stack decision

- **Framework:** React (hooks).
- **Map:** deck.gl 9.2 over `maplibre-gl` 5, bridged via `MapboxOverlay`
  (`@deck.gl/mapbox`) — the same framework-agnostic bridge worldmonitor uses, so the
  map is imperative and React owns only the shell. `@deck.gl/react <DeckGL>` is the
  fallback if a fully-React-managed map is preferred later.
- **State:** Zustand stores (lightweight, worker-message-friendly).
- **Bundler:** Vite. **Basemap:** PMTiles via `@protomaps/basemaps` + `pmtiles` with
  OpenFreeMap (no API key), wired from the libraries' own APIs directly. worldmonitor is
  AGPL-3.0, so it is a **look/interaction reference only — no worldmonitor code is
  copied** (see [TRD](./TRD.md) "Reuse approach & licensing").

## 1. Runtime architecture (client-only SPA)

- **[RT-1] Pure-static, zero backend — GitHub Pages is the target.** Every layer is
  browser-capable: Dagonizer ingest, `TieredGraphStore.oneTier` (N3), IndexedDb
  checkpointing, deck.gl, **and** the LLM ([RT-4]). The objective is full application
  usage served entirely from GitHub Pages — no serverless functions, no API keys, no
  origin server. *(Inferred — [FIU-1].)*
- **[RT-2] Pipeline runs in a Web Worker.** CSV parse → normalize → enrich → score is
  CPU-heavy and must not block the map. Run the ingest DAG via Dagonizer's
  `dagonizer-executor-web` (Web Worker pool). The worker owns the graph store and the
  fold aggregates; it streams **delta messages** to the main thread. *(Inferred —
  [FIU-2].)*
- **[RT-3] Message protocol (worker → UI).** `ingest:progress` (counts, rejects),
  `aggregate:delta` (changed pockets/cells, batched ~10–20 Hz to avoid render thrash),
  `reject:row` (captured bad row), `query:result` (drilldown / evidence / provenance
  responses to UI requests). UI → worker: `upload`, `remap`, `query`, `retune`.
- **[RT-4] LLM narration runs in-browser — no server, ever.** Dagonizer ships the
  adapters for this: `dagonizer-adapter-gemini-nano` (Chrome's built-in on-device
  Prompt API — zero download, zero key) and `dagonizer-adapter-web-llm` (a WebGPU model
  loaded and run client-side). The explainer prefers Chrome built-in AI when present,
  falls back to a WebGPU `web-llm` model, and falls back again to the deterministic
  evidence block with no narration where neither is available. The narration is always
  a presentation layer over already-computed evidence; the product never depends on it
  and never calls out to an origin. *(Inferred — [FIU-3].)*
- **[RT-5] Build targets.** Two tsconfigs: the portable pipeline/domain (current strict
  config) and the browser app (`lib: ["dom","dom.iterable","esnext"]`, `jsx: react-jsx`
  already set). No `node:fs` in any browser-reachable module — uploads read from
  `File`/`Blob` streams. *(Inferred — [FIU-4]; fixes the current `ParseCsvNode` `fs`
  dependency.)*

## 2. App shell & layout

Operator console, not a wizard — everything updates live as rows are accepted
([INGESTION-RESEARCH](./INGESTION-RESEARCH.md) UX). Worldmonitor visual direction:
map-first canvas framed by dense, readable panels.

```
┌──────────────┬───────────────────────────────┬────────────────────┐
│ LEFT RAIL    │            MAP (center)        │ RIGHT RAIL         │
│ • Upload     │  heat / hex pockets / points   │ • Flagged pockets  │
│ • Demo data  │  + local-time scrubber         │ • Evidence pane    │
│ • Schema map │  + score legend                │ • Recommendations  │
│ • Filters    │                                │ • Data-gap warnings│
│ • Tuning     │                                │                    │
├──────────────┴───────────────────────────────┴────────────────────┤
│ BOTTOM PANEL — drilldown table (campaign → creative → page → offer)│
│              + rejected-rows inspector (tab)                        │
└────────────────────────────────────────────────────────────────────┘
```

Compact stat rail near the map (StarMapper influence): mapped leads · profitable
regions · poison regions · unknown regions. Progressive disclosure on zoom; visible
status framing for live / cached / low-confidence states.

## 3. Map design

The map reproduces the **worldmonitor.app** operator look — dense, layered deck.gl over
a dark maplibre basemap — built on those permissive primitives directly (worldmonitor is
a visual reference only; no AGPL code is ported, [§0]). The "read like a weather map"
framing in the [PRD](./PRD.md) is the *reading intent* — glanceable conditions at a
glance, interrogated via the local-time scrubber and the "ask-your-data" query ([S7]) —
delivered through this worldmonitor-style visual language, not a literal weather
rendering.

- **[MAP-1] Layers** (deck.gl): `HeatmapLayer` (score density), `H3HexagonLayer`
  (pockets coloured by tier), `ScatterplotLayer` (provided-geo records), `TripsLayer`
  (click→lead motion). Tier color encodes `scale / watchlist / uncertain / poison`.
- **[MAP-2] Inferred-geo handling (unspoken, critical).** Records whose coordinates are
  an **inferred** country/region centroid must NOT render as precise pins — that would
  present inference as fact. They aggregate to a country/region hexagon, rendered
  distinctly (translucent / hatched) from provided-geo points. The map legend
  distinguishes provided vs derived vs inferred geo. *(Inferred — [FIU-5]; enforces
  [INGEST-PIPELINE](./INGEST-PIPELINE.md) P4/REQ-PROV.)*
- **[MAP-3] Local-time scrubber (unspoken).** Because "2 a.m. Arizona ≠ 2 a.m. London,"
  the time control operates in each pocket's **local** time. Scrubbing a daypart
  re-aggregates pockets by local hour. This is a first-class affordance, not a filter
  checkbox. *(Inferred — [FIU-6].)*
- **[MAP-4] Reads aggregates, not the graph.** The map binds to the in-memory fold
  aggregates ([GRAPH-STORE](./GRAPH-STORE.md) §1); it never queries N3 per frame.
  Selecting a hex issues a bounded `query` for drilldown/evidence.
- **[MAP-5] The map is an answer surface.** A semantic-search hit ([S7]) drives an
  animated `flyTo` + rotate + highlight to the matching data — the user asks and the map
  responds, rather than panning to hunt.

## 4. State model (Zustand)

Stores, all fed by worker deltas ([RT-3]):

- `ingestStore` — per-upload status, counts, throughput, reject count.
- `aggregateStore` — the pocket/cell aggregates driving map + counters + pockets list
  (the hot path; replaced/patched by `aggregate:delta`).
- `viewStore` — viewport, active filters (dimension slice), local-time window, selected
  pocket. Serializable for shareable view state ([FIU-11]).
- `evidenceStore` — lazily-loaded evidence/provenance/drilldown for the selected pocket
  (cold path; populated by `query:result`).
- `rejectStore` — captured bad rows for the inspector.
- `tuningStore` — scoring thresholds/weights (calibration knobs, §5).

Map/UI updates are batched: the worker coalesces `aggregate:delta` and the store
applies them on an animation frame to keep the map at 60fps under load.

## 5. Key surfaces

- **[S1] Upload + schema-mapping.** Drag-drop → worker fingerprints the platform
  (Jaccard column-key match) → induced/proposed column→canonical mapping shown for
  confirm/edit → accepted rows stream immediately. Non-blocking. *(REQ-GEN, squashage
  induction.)*
- **[S2] Demo-data generator panel.** Generates the chaotic vendor export files
  ([INGEST-PIPELINE](./INGEST-PIPELINE.md) REQ-GEN-*) and **downloads** them for the
  user to inspect, then re-upload. Generators never feed the pipeline directly.
  *(Inferred surface — [FIU-7].)*
- **[S3] Rejected-rows inspector.** Captured bad/ambiguous rows are first-class: inspect
  the raw row + reason, fix the mapping, re-run without losing the session. *(REQ-DAG-1;
  inferred surface — [FIU-8].)*
- **[S4] Flagged-pockets list + evidence pane.** Selecting a pocket loads its
  deterministic evidence block (inputs, sample size, confidence, threshold crossed) and
  optional LLM narration. Every input value shows its **provenance badge**
  (provided / derived / inferred). *(PRD; [GRAPH-STORE](./GRAPH-STORE.md) READ-2/3.)*
- **[S5] Drilldown table.** Drilldown `HierarchicalGrouper` over the pocket's records,
  `propertyPriority: [campaign, creative, page, offer]`, expand/collapse via
  `buildPathIndex`.
- **[S6] Tuning panel (calibration knobs — required, not optional).** `scoreBandTier`
  floors and the dimension weights are operator-adjustable; retuning re-scores from the
  retained aggregates without re-ingesting. *(Inferred — [FIU-9]; CLAUDE.md "never
  minimize calibration knobs.")*
- **[S7] "Ask your data" (semantic search → map).** A natural-language box: query →
  worker embeds it (same in-browser embedder) → hybrid kNN over the vector index
  ([GRAPH-STORE](./GRAPH-STORE.md) §8a) → ranked records / entities / pockets with
  back-ref IRIs. Selecting a result sets `viewStore` selection, and the map **flies and
  rotates to** the match's geo location and **highlights** it (pulse the hex, spotlight
  the point, dim the rest); the evidence pane loads it. This replaces browsing with
  asking. Degrades to keyword FTS over `embeddingText` when no embedder is present; an
  optional forced-tool RAG step narrates the retrieved evidence ([RT-4]). *(Inferred —
  [FIU-12].)*

## 6. Provenance & "fill, never invent" in the UI

- **[PROV-UI-1]** Every enriched field renders its provenance kind: provided (solid),
  derived (annotated), inferred (low-confidence styling). Hover shows the activity
  (agent, time, fidelity) from the provenance graph.
- **[PROV-UI-2]** Inferred geo is shown at the fidelity it has (country/region region,
  not a pin) — [MAP-2].
- **[PROV-UI-3] Data-gap warnings.** Missing surfaces (e.g. no postback file uploaded →
  downstream value unknown for these pockets) are surfaced prominently, not hidden;
  low-confidence pockets are labelled, never silently dropped. *(PRD "Confidence and
  data gaps.")*

## 7. Cross-panel synchronization (the core interaction)

The product *is* the synchronized surfaces. A single selection/filter propagates:
left-rail filter → narrows the active dimension slice → map re-projects the geo view →
pockets list re-ranks → selecting a pocket → evidence pane + drilldown table load that
pocket's records → provenance badges resolve. The local-time scrubber re-aggregates all
of the above in pocket-local time. Keep one source of truth (`viewStore` selection +
`aggregateStore` data); panels are projections of it.

## 8. Build & deploy (GitHub Pages, pure static)

- Vite SPA; browser tsconfig (`lib: dom`); Web Worker entry for the pipeline
  (`dagonizer-executor-web`) and a second utility worker for generators. **No
  serverless functions** — the entire app, including LLM narration ([RT-4]), is static
  assets served from GitHub Pages.
- **[DEPLOY-1] Pages specifics.** Set Vite `base: '/leadography/'` (project-pages
  subpath); add a `404.html` SPA fallback (or use hash routing) since Pages has no
  server-side rewrite; commit a `.nojekyll` file so hashed asset dirs are served.
- **[DEPLOY-2] No cross-origin isolation.** GitHub Pages cannot send COOP/COEP headers,
  so nothing in the design may require `SharedArrayBuffer`. The chosen paths avoid it:
  standard Web Workers (not SAB-threaded), WebGPU `web-llm` (WebGPU needs no COOP/COEP),
  and Chrome built-in AI (no download, no headers). Pick web-llm builds/models that run
  WebGPU-only.
- **[DEPLOY-3] Capability degradation is graceful.** WebGPU/Chrome-AI absent → no
  narration, full deterministic product. The app states the active LLM backend (built-in
  / web-llm / none) in the status framing.
- The pipeline/domain packages stay framework-free and Node+browser portable so they
  remain reusable post-contest ([PRD](./PRD.md) "Reusability").

## 9. Inferred & unspoken requirements (this layer)

- **[FIU-1]** Client-only static SPA — all substrate is browser-capable; no backend for
  the core demo.
- **[FIU-2]** Pipeline runs in a Web Worker so the map stays responsive; UI binds to
  streamed fold deltas.
- **[FIU-3]** LLM narration runs in-browser only (Chrome built-in AI → WebGPU web-llm →
  none); the product degrades to deterministic evidence with no LLM and never calls a
  server.
- **[FIU-4]** Browser build target + DOM lib + no `node:fs` in the upload path (the
  current `ParseCsvNode` violates this).
- **[FIU-5]** Inferred-centroid geo must not render as precise pins; provided vs derived
  vs inferred geo are visually distinct.
- **[FIU-6]** Time controls operate in pocket-local time (the "2 a.m." requirement is a
  UI affordance, not just a data note).
- **[FIU-7]** The demo-data generators are a UI surface that produces **downloadable**
  files the user re-uploads — not an auto-feed.
- **[FIU-8]** Rejected rows are a first-class inspect/remap/re-run surface.
- **[FIU-9]** Scoring thresholds/weights are operator-tunable calibration knobs.
- **[FIU-10]** Every enriched value carries a visible provenance affordance; nothing
  inferred is presented as hard fact.
- **[FIU-11]** View state (filters, viewport, selection, local-time window) is
  serializable for shareable presets.
- **[FIU-12]** Semantic Q&A is a first-class surface: a natural-language query drives a
  map fly-to + highlight, not a list the user reconciles by hand. Real-time in-browser
  embedding makes the index queryable moments after upload.

## 10. Open decisions

- LLM narration is **resolved**: in-browser only — Chrome built-in AI
  (`dagonizer-adapter-gemini-nano`) preferred, WebGPU `web-llm`
  (`dagonizer-adapter-web-llm`) fallback, deterministic-only as final fallback. No
  backend ([RT-4], [DEPLOY-1..3]).
- Which `web-llm` model to bundle/lazy-load (size vs quality, WebGPU-only). Recommend a
  small instruct model, lazy-loaded on first narration request so initial paint is fast.
- Whether the demo-data generators run in the ingest worker or a separate utility
  worker. Recommendation: a separate utility worker so generation never contends with an
  active ingest run.
