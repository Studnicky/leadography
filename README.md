<p align="center">
  <a href="https://studnicky.github.io/leadography/">
    <img src="public/myrm-icon.png" alt="Myrm, Leadography's all-seeing data assistant" width="220" />
  </a>
</p>

<h1 align="center">Leadography</h1>

<p align="center"><em>A weather map for media traffic: where the money and the rot actually are.</em></p>

<p align="center">

[![contest](https://img.shields.io/badge/ITM%20Build%20Challenge-should%20win-E0B04A)](docs/CHALLENGE.md)
[![Myrm](https://img.shields.io/badge/%23MYRM-all--seeing-5CDBBB)](https://en.wikipedia.org/wiki/Myrmidons)
[![not just a dashboard](https://img.shields.io/badge/not%20just-a%20dashboard-DB5C7C)](public/llms.txt)
[![signals](https://img.shields.io/badge/signals-intelligence%20pipeline-5C7CDB)](docs/TRD.md)
[![postback truth](https://img.shields.io/badge/postback%20truth-%3E%20platform%20CPL-E0B04A)](docs/PRD.md)
[![drilldown](https://img.shields.io/badge/drilldown-source%20of%20truth-BB5CDB)](docs/DRILLDOWN.md)
[![market position](https://img.shields.io/badge/market-positioned-5CDBBB)](docs/PRODUCT-ANALYSIS.md)
[![weather map](https://img.shields.io/badge/weather%20map-data%20murmurs-7CDB5C)](README.md)
[![Myrm gaze](https://img.shields.io/badge/watcher%27s%20gaze-nothing%20hides-5CDBBB)](docs/MYRM-SIGNAL-TRAIL.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-5C7CDB?logo=typescript&logoColor=white)](package.json)
[![React](https://img.shields.io/badge/React-map--first-5CDBBB?logo=react&logoColor=111827)](src/app/App.tsx)
[![Vite](https://img.shields.io/badge/Vite-GitHub%20Pages-BB5CDB?logo=vite&logoColor=white)](.github/workflows/pages.yml)

</p>

<p align="center">
  <a href="https://studnicky.github.io/leadography/">
    <img src="public/og-image.png" alt="Leadography: Leadography turns messy ad, postback, and CRM exports into a weather map that shows what your data only murmurs." width="1200" />
  </a>
</p>

Leadography turns messy ad, postback, and CRM exports into a weather map that shows what your data only murmurs.

Leadography is a map-first truth layer for media buyers. It shows where traffic is actually profitable, poisoned, or underfed by geography, local time, source, campaign, device, and downstream outcome.

Built for the [It's Today Media build challenge](docs/CHALLENGE.md), Leadography helps buyers stop optimizing against platform-reported CPL alone and instead steer spend using real postback, CRM, quality, unsubscribe, and revenue signals.

## What it does

- Uploads or generates messy vendor-style exports.
- Normalizes spend, click, lead, postback, and quality records into one canonical model.
- Joins records across systems using the strongest available keys.
- Enriches records with geography and local-time context.
- Scores traffic pockets as scale, watchlist, uncertain, or poison with deterministic evidence.
- Displays profitable and toxic traffic on a map-first dashboard.
- Provides drilldowns for campaigns, publishers, devices, offers, dayparts, and geos.
- Includes Myrm, the all-seeing data assistant that queries and explains the user's own data.

## Why this problem

Performance media buyers steer on platform-reported metrics. Every ad platform counts a "conversion" the moment a form is submitted and reports it as cost-per-lead. But the real outcome lands elsewhere and later: the affiliate network's postback says approved or rejected; the CRM records whether the contact was valid, duplicated, or junk; the ESP records whether the new subscriber unsubscribed or filed a complaint the next morning; revenue closes hours or days after the click in a system with a different ID scheme. The platform never sees any of that, so its metrics never update.

Two failure modes follow. Poison pockets are traffic segments with an attractive CPL that collapse downstream — junk leads, validation failures, fraud bursts, elevated unsubscribes. Buyers scale them because they look cheap. Starved scale pockets are segments with an ugly CPL that monetize well once postbacks and CRM outcomes are joined in. Buyers cut them because the platform never sees the back half. Both failures are invisible in any single vendor's dashboard, and both compound over time as budget flows toward what looks good and away from what actually works.

The problem is spatial and temporal, not just segmental. The same campaign behaves differently by DMA and by local hour. A 2 a.m. traffic spike in Phoenix is not a 2 a.m. spike in London — but most buyers report on UTC and aggregate to campaign level, which buries the pocket-level signal entirely.

Existing tools do not close this gap. Attribution platforms demand warehouse prep and still answer to platform-reported metrics upstream. Reporting copilots summarize the wrong numbers back with better prose. Neither joins ad-buy rows to real postback and CRM outcomes, and neither makes the result spatial and local-time-aware. Leadography is built from the ground up to do exactly that: ingest the messy bundle of vendor exports, join them on the strongest available key, resolve each record to its local timezone and geo cell, score every pocket with deterministic math, and render the result as a weather map of profitable and toxic traffic.

## Challenge fit

Leadography addresses the challenge as a real tool for a media-buying team, judged on problem selection, functional execution, and extensible code quality.

| Challenge requirement | Leadography implementation |
| --- | --- |
| Deliver value to ITM's media-buying team | Targets paid traffic operators across Meta, Google, TikTok, Taboola, native, affiliate, and lead-generation funnels. |
| Pick a real operator problem | Finds the money and the rot hidden across fragmented exports instead of generating more ads or summarizing platform dashboards. |
| Functional execution | Ships as a CSV/JSON-first, hosted, map-first web app that ingests realistic exports, normalizes identifiers, scores traffic pockets, explains recommendations, and lets operators ask questions in plain language. |
| Code quality and extensibility | Uses a browser-first architecture: Dagonizer orchestration, json-tology schemas, browser-safe geo/time enrichment, one-tier RDF graph storage, deterministic scoring, deck.gl/MapLibre visualization, and a documented connector roadmap. |
| AI tools encouraged, but build matters | Keeps deterministic scoring as the system of record; Myrm phrases, queries, navigates, and explains evidence from the user's own data. |

## Current state

The current app ships the full contest pipeline: CSV/JSON/NDJSON ingest, demo-data generation, schema/source confirmation, browser-worker normalization, graph joins, local-time geo scoring, drilldown, 2D/3D map modes, graph mode, analytical bottom panels, exports, theme controls, onboarding, and Myrm.

Against the challenge goals, Leadography is meeting the core bar: it is a live, hosted, map-first media-buying tool; it targets a real ITM operator problem; it works from realistic exports; it surfaces non-obvious traffic-quality findings; and the README documents what it does, why this problem matters, and the next-stage vision. The remaining gaps are the productization layer after the contest: live connectors, server-backed ingest, multi-user persistence, scheduled imports, and deeper per-signal evidence inspection.

The market scan is in [docs/PRODUCT-ANALYSIS.md](docs/PRODUCT-ANALYSIS.md). Short version: attribution suites, marketing data hubs, affiliate trackers, and geospatial BI tools each own adjacent territory, but Leadography's wedge is the combination of postback/CRM truth, traffic-pocket scoring, local-time geography, one drilldown control plane, and Myrm as an evidence-bound operator guide.

Current verification commands:

```bash
npm run typecheck:app
npm run typecheck
npm run typecheck:tests
npm run test
npm run test:browser-map
npm run build
```

Focused UI substrate coverage is in `tests/e2e/*substrate*.test.*`. The current browser acceptance, UI remediation ownership, and unresolved QA gates live in [docs/FRONTEND.md](docs/FRONTEND.md). Map-specific render and perf gates live in [docs/MAP-RENDERING-AUDIT.md](docs/MAP-RENDERING-AUDIT.md). The focused map browser gate is `npm run test:browser-map`; it builds the production bundle and verifies real 2D MapLibre/deck and 3D deck globe canvas/WebGL instantiation, renderer-ready budgets, heatmap toggle persistence, graph transition control visibility, and data-backed desktop layer stacks across the responsive viewport matrix.

## Run / deploy

```bash
npm install       # install deps
npm run dev       # local dev server (http://localhost:5173)
npm run build     # production build → dist/
npm run preview   # preview the dist/ build locally
```

**GitHub Pages** — after `git@github.com:Studnicky/leadography.git` exists, run:

```bash
bash scripts/setup-github-pages.sh Studnicky/leadography
```

The setup script sets or updates `origin`, pushes local `main`, and configures GitHub Pages to deploy through GitHub Actions. The `.github/workflows/pages.yml` action runs `npm ci && npm run build`, uploads `dist/` as a Pages artifact, and deploys via `actions/deploy-pages`.

The build uses `base: './'` (relative) so asset paths work whether the site is served at the root or under a project-pages subpath like `/leadography/`. `public/404.html` provides the SPA deep-link fallback for client-side routing; `public/.nojekyll` prevents Jekyll from filtering hashed asset directories.

## Using the app

1. Open the app and use **Try it now** to load the built-in sample, or upload vendor CSV/JSON/NDJSON exports.
2. Confirm detected sources and schema mappings when prompted.
3. Use the left rail to tune demo generation, ingestion settings, and drilldown filters.
4. Read the map by pocket tier: scale, watchlist, uncertain, and poison.
5. Use the bottom drawer for Pockets, Enrichments, Rejects, Data Gaps, Anomalies, and Tuning.
6. Keep Drilldown as the shared control plane. Reset, export, filters, groups, sort, map clicks, chart selections, graph selections, and Myrm commands all operate on the same scoped report.
7. Ask Myrm questions about the loaded data. Myrm can report deterministic map diagnostics, navigate tabs, explain pockets, run insights, apply non-destructive configuration changes, and route map or Drilldown commands through the same FSM events as the visual controls.
8. Use **Clear data** when you want to wipe the current local browser session.

## Repository metadata

- **Name:** `leadography`
- **Description:** Leadography turns messy ad, postback, and CRM exports into a local-time traffic map that shows where media spend is profitable, poisoned, or underfed.
- **Demo URL:** <https://studnicky.github.io/leadography/>
- **Topics:** `media-buying`, `affiliate-marketing`, `lead-generation`, `marketing-analytics`, `attribution`, `adtech`, `react`, `typescript`, `vite`, `deckgl`, `maplibre`, `rdf`, `sparql`, `semantic-search`, `ai-assistant`, `data-visualization`

## Documentation

- `docs/CHALLENGE.md` — the It's Today Media build challenge, recorded: scope, deadline, judging, and how Leadography answers it
- `docs/PITCH.md` — executive pitch: the problem, why it isn't already solved, and what a judge sees in five minutes
- `docs/PRD.md` — product requirements for the contest build and the product wedge behind it
- `docs/TRD.md` — technical design grounded in a verified workspace reuse audit, with the assembled stack by pipeline stage
- `docs/ARCHITECTURE.md` — how the pieces fit together end-to-end, with the MVP-core vs extensibility boundary
- `docs/INGEST-PIPELINE.md` — ingest pipeline requirements (tooling standards, `REQ-*` spec) and the fine-grained Dagonizer DAG topology
- `docs/GRAPH-STORE.md` — graph backend design: hot/cold responsibility split, named-graph layout, store tiers, write/read paths, identity joins, provenance
- `docs/FRONTEND.md` — map-first operator UI design: client-only React SPA, Web-Worker pipeline, deck.gl map, state model, surfaces, provenance affordances, browser acceptance gates, and UI remediation ownership
- `docs/INGESTION-RESEARCH.md` — external source-system research, canonical ingest model, and cartographer-derived streaming ingest design
- `docs/DRILLDOWN.md` — drilldown data lifecycle and synchronization across map, graph, charts, tables, and Myrm
- `docs/MAP-PARITY-EXECUTION-PLAN.md` — active execution plan for 2D/3D map parity, accuracy, Drilldown synchronization, performance, and Myrm integration
- `docs/MYRM-DESIGN.md` — Myrm's on-screen appearance, mood states, and theme-driven sprite contract
- `docs/PRODUCT-ANALYSIS.md` — goal-fit assessment, market alternatives, strengths, weaknesses, and unique positioning

Audit logs, handoff notes, and build-phase scratch docs are kept in git history rather than the current documentation tree. Current remediation gates live in the active architecture, frontend, drilldown, map audit, and map parity execution documents. Human-facing run, deploy, usage, current-state, and future-phase guidance lives here in the README.

## Demo data

The generators produce 12 faithful, deliberately-messy vendor export files at a configurable row count — one per ad platform, affiliate network, CRM, and ESP. Each file matches what the real vendor actually exports: column names, envelope shape, date formats, numeric serialization, and all. The exports are also chaotic by design: missing fields, garbled numbers, mixed date formats, duplicate rows, inconsistent casings — exactly the noise the ingest pipeline must detect, edge-guard, and trace with provenance.

### How the demo works

1. Open the **Demo data** panel and click **Generate** (or call `Generators.generateBundle({ options: { count: 500 } })` directly).
2. Download any or all of the 12 files and verify they look like real exports from each vendor.
3. Re-upload them through the normal **Upload** flow — the identical ingest DAG runs, just as it would for a live integration.
4. Watch the map populate in real time as the pipeline normalizes, enriches, and scores each record.

Alternatively, the generated `bytes` can be passed straight into the ingest entrypoint without saving to disk, skipping the manual round-trip while exercising the same code path.

### Three non-obvious findings in the demo dataset

The default bundle (seed 1337, 500 rows) is engineered so three findings emerge only after cross-platform, local-time resolution — the kind of signal that's invisible in any single vendor's dashboard:

**A cheap but rotten traffic source.** One publisher subid drives roughly a quarter of ad-side clicks but produces overwhelmingly rejected postbacks across every affiliate network file. The signal only surfaces when ad-click data is joined to postback status — and it is confirmed by elevated bounce and unsubscribe rates in the ESP files.

**A geo×daypart value pocket.** Phoenix, AZ in local evening hours (18:00–22:00) has consistently approved postbacks and elevated deal values. This pocket is invisible in aggregate ad-platform metrics. It only appears after resolving each contact's timestamp to their local timezone and slicing the CRM deal values by region and local hour.

**A campaign whose platform-reported conversions don't survive downstream.** One Meta campaign reports several times more conversions than comparable campaigns of similar click volume. Its CRM records are mostly unqualified duplicates and its affiliate network postbacks are predominantly rejected — the discrepancy is only visible by joining the Meta `Campaign ID` to the downstream files via shared click IDs.

These findings demonstrate the core value of the pipeline: messy, siloed vendor exports produce a cross-platform, local-time-resolved picture that no single source can provide.

## Future Phases

The contest build establishes the canonical data model, ingest DAG, scoring engine, and map-first UI. It is intentionally static and browser-first for the challenge, but the underlying pattern is closer to a national-security-grade ingestion and visualization tool than a marketing dashboard: messy third-party exhaust becomes canonical records, graph lineage, pocket-level geospatial intelligence, and operator-facing evidence. The same class of product has shown up in serious government and intelligence-adjacent markets, including work in the orbit of companies like Anomaly Six. Leadography is the contest-scale version of that shape.

**Phase 1 — live connectors.** The current build is CSV/JSON-first by design: it runs on real exports without any integration work. The next stage adds direct API connectors to Meta, Google, TikTok, and Taboola for spend and click data, and to Everflow, TUNE, and similar networks for postback streams. The `ripperoni` HTTP/DAG stack is the fit. This removes the manual export-upload cycle and makes the pipeline a standing live layer rather than a per-session analysis.

**Phase 2 — server-backed ingestion.** The static app proves the whole loop without a backend, but a server makes the product materially better: connector credentials stay off-device, long-running ingests move to durable queues, raw exports land in object storage, normalized records land in a columnar lake, and every DAG run gets resumable checkpoints, audit logs, retry policy, and team-visible status. This is the point where Leadography stops being a per-browser analysis session and becomes a continuous intelligence layer.

**Phase 3 — production graph, vectors, and geo indexes.** The contest ships an in-browser single-tier graph (N3.js) with Comunica SPARQL, an in-memory cosine vector index with IndexedDB snapshot persistence, and a `SqliteVecStore` (`wa-sqlite`) headless/Node-scale option. The server-backed version expands this into N3 hot state, Oxigraph warm graph queries, Fuseki cold historical queries, native vec0/vector-index KNN, PostGIS/H3 geospatial indexes, precomputed map tiles, and partitioned lineage by tenant, source, campaign, and time window.

**Phase 4 — performance optimization.** Browser performance work focuses on worker flamegraphs, row-batch sizing, transferables, memoized deck.gl layers, progressive LOD, cached drilldown projections, incremental graph hydration, virtualized tables, and WASM/vector-store hot paths. Server performance adds pre-aggregation, materialized pocket cubes, streaming deltas, background embedding, query-result caches, and load-shed queues so the UI stays interactive while the data volume grows from thousands of rows to millions.

**Phase 5 — richer intelligence surfaces.** The current build ships anomaly detection, automated holdout and retest suggestions, creative-angle and landing-page change correlation, and a `NarrativeComposer` that phrases deterministic evidence in operator language. Future surfaces accumulate these findings across sessions, add XLSX import, live/periodic FX conversion, suppression-list workflows, budget-shift recommendations, team annotations, and channel notifications.

**Phase 6 — persistence, collaboration, and governance.** The contest build persists the fold accumulator, graph N-Quads, and vector index to IndexedDB with DAG checkpoint-resume for aborted ingests. A production deployment adds accounts, RBAC, tenant isolation, immutable run logs, shareable investigation states, OPFS/offline sync where useful, exportable evidence packets, and compliance-grade provenance for every recommendation.

**Phase 7 — richer geospatial operations.** The current build includes 2D, 3D, heatmap, trip, geohash LOD, record LOD, and graph modes. The production version hardens those surfaces with precomputed tiles, progressive map snapshots, better high-volume animation controls, and QA around every viewport so the map remains the primary operator surface at larger data volumes.
