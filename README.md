# leadography

Leadography turns a media buyer's scattered ad, postback, and CRM exports into a weather map of their traffic — read where the money and the rot actually are, in local time, and ask it in plain language. It finds where traffic is actually good, not just where platform metrics look cheap.

The first target is the It's Today Media build contest. The build is intentionally contest-useful and owner-useful: CSV-first, evidence-heavy, and reusable outside a single client.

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
