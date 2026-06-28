# leadography

Leadography turns a media buyer's scattered ad, postback, and CRM exports into a weather map of their traffic — read where the money and the rot actually are, in local time, and ask it in plain language. It finds where traffic is actually good, not just where platform metrics look cheap.

The first target is the It's Today Media build contest. The build is intentionally contest-useful and owner-useful: CSV-first, evidence-heavy, and reusable outside a single client.

## Why this problem

Performance media buyers steer on platform-reported metrics. Every ad platform counts a "conversion" the moment a form is submitted and reports it as cost-per-lead. But the real outcome lands elsewhere and later: the affiliate network's postback says approved or rejected; the CRM records whether the contact was valid, duplicated, or junk; the ESP records whether the new subscriber unsubscribed or filed a complaint the next morning; revenue closes hours or days after the click in a system with a different ID scheme. The platform never sees any of that, so its metrics never update.

Two failure modes follow. Poison pockets are traffic segments with an attractive CPL that collapse downstream — junk leads, validation failures, fraud bursts, elevated unsubscribes. Buyers scale them because they look cheap. Starved scale pockets are segments with an ugly CPL that monetize well once postbacks and CRM outcomes are joined in. Buyers cut them because the platform never sees the back half. Both failures are invisible in any single vendor's dashboard, and both compound over time as budget flows toward what looks good and away from what actually works.

The problem is spatial and temporal, not just segmental. The same campaign behaves differently by DMA and by local hour. A 2 a.m. traffic spike in Phoenix is not a 2 a.m. spike in London — but most buyers report on UTC and aggregate to campaign level, which buries the pocket-level signal entirely.

Existing tools do not close this gap. Attribution platforms demand warehouse prep and still answer to platform-reported metrics upstream. Reporting copilots summarize the wrong numbers back with better prose. Neither joins ad-buy rows to real postback and CRM outcomes, and neither makes the result spatial and local-time-aware. Leadography is built from the ground up to do exactly that: ingest the messy bundle of vendor exports, join them on the strongest available key, resolve each record to its local timezone and geo cell, score every pocket with deterministic math, and render the result as a weather map of profitable and toxic traffic.

## Run / deploy

```bash
npm install       # install deps
npm run dev       # local dev server (http://localhost:5173)
npm run build     # production build → dist/
npm run preview   # preview the dist/ build locally
```

**GitHub Pages** — push to `main`; the `.github/workflows/pages.yml` action runs `npm ci && npm run build`, uploads `dist/` as a Pages artifact, and deploys via `actions/deploy-pages`. Enable Pages in the repo settings (`Source: GitHub Actions`) before the first push.

The build uses `base: './'` (relative) so asset paths work whether the site is served at the root or under a project-pages subpath like `/leadography/`. `public/404.html` provides the SPA deep-link fallback for client-side routing; `public/.nojekyll` prevents Jekyll from filtering hashed asset directories.

## Docs

- `docs/CHALLENGE.md` — the It's Today Media build challenge, recorded: scope, deadline, judging, and how Leadography answers it
- `docs/PITCH.md` — executive pitch: the problem, why it isn't already solved, and what a judge sees in five minutes
- `docs/PRD.md` — product requirements for the contest build and the product wedge behind it
- `docs/TRD.md` — technical design grounded in a verified workspace reuse audit, with the assembled stack by pipeline stage
- `docs/ARCHITECTURE.md` — how the pieces fit together end-to-end, with the MVP-core vs extensibility boundary
- `docs/INGEST-PIPELINE.md` — ingest pipeline requirements (tooling standards, `REQ-*` spec) and the fine-grained Dagonizer DAG topology
- `docs/GRAPH-STORE.md` — graph backend design: hot/cold responsibility split, named-graph layout, store tiers, write/read paths, identity joins, provenance
- `docs/FRONTEND.md` — map-first operator UI design: client-only React SPA, Web-Worker pipeline, deck.gl map, state model, surfaces, provenance affordances
- `docs/BUILD-PLAN.md` — reconciliation across all docs: the copy-from-where manifest, the greenfield inventory, gaps/risks (mostly resolved), the test strategy, and a substrate-first build order
- `docs/FUTURE.md` — the out-of-scope register: deliberately-deferred work recorded for post-contest expansion
- `docs/PARALLEL-WORK.md` — multi-session ownership map: disjoint work seams so several sessions can run the same codebase without colliding
- `docs/INGESTION-RESEARCH.md` — external source-system research, canonical ingest model, and cartographer-derived streaming ingest design
- `docs/STATUS.md` — live build status reconciled from the tree: what's done, gaps in done areas, remaining work, and obsolete code to retire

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

## Next-stage vision

The contest build establishes the canonical data model, ingest DAG, scoring engine, and map-first UI. The post-contest roadmap extends each layer.

**Connectors replace CSV upload.** The current build is CSV/JSON-first by design — it runs on real exports without any integration work. The next stage adds direct API connectors to Meta, Google, TikTok, and Taboola for spend and click data, and to Everflow, TUNE, and similar networks for postback streams. The `ripperoni` HTTP/DAG stack is the fit. This removes the manual export-upload cycle and makes the pipeline a standing live layer rather than a per-session analysis.

**Production graph and persistent vectors.** The contest ships an in-browser single-tier graph (N3.js) and an in-memory cosine vector index. Post-contest, the graph tier expands to a three-tier architecture — N3 hot for the current session, Oxigraph warm for the working dataset, Fuseki cold for historical cross-session queries — supporting multi-user and multi-session use. The vector store moves to `sqlite-vec` via wa-sqlite for persistent embeddings that survive page refreshes and accumulate over time.

**Alerting and automated experimentation.** Anomaly alerting (sudden shifts in postback approval rate, unsubscribe spike, CPL inversion) with Slack and Discord delivery. Automated holdout and retest suggestions when a pocket crosses a confidence threshold — the system proposes a test budget and tracks the result. Creative-angle and landing-page change correlation, attributing performance shifts to observable upstream changes rather than requiring the buyer to notice them manually.

**Persistence and sharing.** The current build stores session state in memory. Durable persistence via IndexedDB (checkpoint and entity storage) is planned — see [docs/REMEDIATION.md](./docs/REMEDIATION.md) P7. Post-contest: persistent multi-session accounts, shareable view states, and multi-device sync so a team can annotate and act on the same traffic map.
