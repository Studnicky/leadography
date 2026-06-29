# Leadography — Remaining Work

> Ticket board for work **not yet done**. Completed work is removed from this file —
> git history is the record. The substrate (ontology, schemas, entities, 12 adapters,
> the §9 ingest DAG, streaming scatter/gather/bounded fold, DAG checkpoint-resume
> (an aborted ingest captures a checkpoint at the interrupted cursor and resumes
> from it on the next run — IndexedDB-backed in the worker, in-memory headless),
> 7-signal intelligence scoring model, `oneTier` graph + provenance + correlation,
> `InMemoryVecStore` + real `TransformersEmbedder` + `HybridSearch`, the 6 LLM
> tool-call schemas, the pure-FSM front end driving a real worker, the deck.gl map
> with MapView/\_GlobeView and LOD-clamped ScatterplotLayer nodes, and the end-to-end
> browser ingest) is built and green: `tsc` 0 (node + app configs), eslint clean,
> 869 unit tests pass, `vite build` green, demo runs in-browser (deck globe with
> visible LOD nodes, load → reify → embed → map populates).
>
> **Contents and settings are delivered.** Every algorithm knob is sourced from the
> canonical `ConfigEntity` schema (`signals`, `tierThresholds`, `sourceEval`,
> identity/coref, llm, performance, `vectorCollection`); `SET_CONFIG` flows deltas
> through the FSM to the worker, which re-derives outputs from already-stored data
> without re-ingesting; `StageConfig` and the scoring nodes read live config, not
> module constants. Entities, the derived analysis schemas
> (`TrafficSegment`/`TrafficPocketScore`/`Recommendation`/`DataGap`), and the six LLM
> tool-call schemas are fully `description`-annotated (LLM schemas also carry
> `examples`); the `TuningPanel` generates its controls and help text from
> `SchemaIntrospect.configFields()`, so the settings UI never drifts from the schema.
>
> **Map renderer is deck.gl.** `<DeckGL>` with `MapView` (2D mercator) and
> `_GlobeView` (3D globe) toggled via the `views` prop on `SET_MAP_MODE`. Basemap:
> `GeoJsonLayer` of bundled `world-atlas` country polygons over a dark-ocean
> `SolidPolygonLayer` — no maplibre, no PMTiles, no tile server. Data layers:
> `ScatterplotLayer` with pixel-clamped LOD; `ArcLayer` flows; highlight ring for
> selected pocket. `MAP_READY` fires from deck's `onLoad`.
>
> **Exhaustive drilldown.** `Query.drilldownFromGraph` issues a per-dimension SPARQL
> query keyed on the pocket's dimension and returns every record in the pocket;
> `DrillDown` builds the tree. One `Geohash.encode` encoder is shared by
> the fold and the drilldown.
>
> **Geo provenance.** Pockets carry a real `geoType` (`derived`/`inferred`);
> `PocketCoord` prefers the record's actual geohash-4 cell over the coarse country
> centroid; inferred-geo pockets render distinctly (fainter).
>
> Plan set: [PRD](./PRD.md) · [TRD](./TRD.md) · [ARCHITECTURE](./ARCHITECTURE.md) ·
> [INGEST-PIPELINE](./INGEST-PIPELINE.md) · [GRAPH-STORE](./GRAPH-STORE.md) ·
> [FRONTEND](./FRONTEND.md) · [PARALLEL-WORK](./PARALLEL-WORK.md) (execution DAG) ·
> [FUTURE](./FUTURE.md) (deferred).

---

## Track 5 — UI framework & theming

**Wave 1 ✓** Tailwind v4, shadcn/ui primitives (`src/app/ui/`, 19 components),
`cn` helper, `controlled.ts` table adapter. `AppState`/`AppEvent`/`AppMachine`
extended with `theme`, `palette`, `ui.{sidebarOpen,commandOpen,bottomTab}`,
`tableViews`, and `SET_THEME`/`PALETTE_DERIVED`/`SET_SIDEBAR`/`SET_COMMAND_OPEN`/
`SET_BOTTOM_TAB`/`TABLE_VIEW_CHANGED` reducers. `AppRuntime` derives the initial
palette on startup; `applyCssVars` writes CSS custom properties to `:root`.

**Wave 2 ✓** All map/deck.gl colors token-driven via `palette.rgba`. Role schema
includes full tier depth, map, heat-ramp, and overlay tokens (`map-drilldown-scope`,
`map-trips`). `LeadoMap` DOM surfaces use CSS vars.

**Wave 3 — in progress.** Restyle all 21 panels in `src/app/panels/` to shadcn
primitives. Tables adopt `controlled.ts`. `ThemePanel` and ⌘K command list added.
Parallel dispatch by disjoint file ownership.

**Wave 4 — upcoming.** Swap `App.tsx` shell to kit primitives (controlled sidebar,
header, tabs). Remove bare inline `React.CSSProperties` styles.

---

## Track 3 — Conversational agent (Myrm)

- **T3.2 — Myrm conversational agent (delivered).** `src/myrm/` (DOM-free contracts) +
  `src/app/myrm/` (the agent) + `MyrmPanel` (the chat surface) are built and lint-clean.
  Myrm is a bounded ReAct loop (`MyrmStep`: thought → action → observe) over a capability
  registry (`MyrmCapabilities`) of 11 query capabilities (evidence, drilldown, provenance,
  semantic-search, insight-rows, list-insights, list-pockets, describe-schema,
  list-anomalies, explain-pocket, trace-lineage) and 12 command capabilities (navigate,
  select, open-drilldown, set-group-by, set-map-mode, show-insight, show-search,
  tune-config, set-thresholds, retune, export-download, run-experiment) that map to
  `AppEvents` via `MyrmActions`. It is non-destructive (never clears, uploads, generates,
  or caps). `MyrmAgent` runs on the main thread, reads worker data through
  `WorkerQueryClient`, resolves its LLM from `LlmProvider`, and dispatches command events
  through the runtime. **AC:** a plain-language question about a pocket or setting returns
  a grounded response; with no LLM backend the agent degrades to a deterministic
  top-pocket summary.

## Track 4 — Remaining functional gaps (content/behavior, not layout)

- **FE-5a — Source-type confirm surface (delivered).** The worker runs a cheap
  sample-detect pass on each uploaded file (first 64 KB, up to 20 rows, deterministic
  coin-sort), emits `source:detected { detectedModel, recordType, confidence }`, and
  auto-proceeds when `confidence >= llmConfidenceThreshold` (all 12 known vendors
  classify at 1.0). Low-confidence uploads pause for user confirmation via
  `SourceConfirmPanel`.
- **S1-COLUMNS — Per-column schema mapping (delivered).** `ShapeObservationAccumulator` +
  `SchemaInducer` (coinsort induction) run on unknown uploads and produce a candidate
  field map; `SchemaMappingPanel` surfaces the mapping for operator confirmation; `InducedAdapter`
  ingests under the confirmed map.
- **T4.2 — Data-gap warnings (delivered).** The worker derives `DataGap[]` from the
  stored fold (per-signal gaps + a "no downstream value data" warning when no value
  surface was ingested) and flags low-sample pockets below the live
  `sourceEval.minBaselineSamples` knob; `DataGapPanel` renders them. `EvidenceView`
  renders the per-signal "why".
- **MAP-3 — Local-time scrubber + TripsLayer (delivered).** `SET_DAYPART` filters the
  map to a pocket-local hour from already-streamed pockets (RT-7, client-side);
  `TripsLayer` animates click→lead motion (lead records carry a realistic intra-cell geo
  offset from their click so the motion is visible without disturbing pocket aggregation).
- **Anomaly detection → toast (delivered).** `AnomalyDetector` (z-score) fires
  `ANOMALIES_DETECTED` → `ToastHost` popup + `AnomalyPanel` in the bottom tab. No
  Slack/Discord.
- **NarrativeComposer (delivered).** `NarrativeComposer` (evidence-gated, deterministic
  fallback) composes on evidence load via `AppRuntime` and on `explain-pocket` via
  `MyrmCapabilityExecutor`; output surfaces in `EvidenceView` and Myrm chat.
- **Experiments panel (delivered).** `HoldoutSuggester`, `CreativeAngleCorrelator`, and
  `LandingPageDiff` back the `ExperimentsPanel`; Myrm `run-experiment` capability
  dispatches `RUN_EXPERIMENT` events.
- **Lineage queries (delivered).** `lineageQuery.ts` builds SPARQL with `owl:sameAs+`
  identity cluster and `prov:wasDerivedFrom+` provenance lineage, consumed by Myrm
  `trace-lineage`.
- **Deploy.** No git remote is configured; a live URL requires remote + push + Pages
  enable — the owner's action. The `.github/workflows/pages.yml` + `base` + `404.html`
  + `.nojekyll` assets exist and the local build is green; deploy is blocked on pushing
  to a remote.

---

## Optional / post-contest (deferred — see [FUTURE](./FUTURE.md))

`TieredGraphStore.threeTier`; native vec0 KNN (SqliteVecStore ships as a headless option;
browser in-memory is the default); direct platform/postback connectors; XLSX import;
live FX; OPFS multi-device sync; multi-session persistence; behavioral test runners for
the remaining ported modules (geo, dimensions, drilldown, graph, ontology/entities).
Drilldown perf: the exhaustive query keys on platform then refines client-side — fine at
demo scale; add country/region to the SPARQL key if volumes grow.
