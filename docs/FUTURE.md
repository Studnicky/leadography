# Leadography — Future Expansion (out of scope for the contest)

> The register of deliberately-deferred work. Anything cut from the contest build to keep
> it shippable is recorded **here**, not silently dropped. This consolidates and extends
> the [PRD](./PRD.md) "Phase 2" and [ARCHITECTURE](./ARCHITECTURE.md) §9 roadmap. Items
> here are post-submission; the core build does not depend on any of them.

## Pipeline & data

- **Live FX currency conversion.** The contest build *normalizes / parses* localized
  numbers and currency with `Intl` (hardcoded, IANA-style math, no network); converting
  between currencies needs live/periodic exchange rates → future.
- **Direct platform & postback connectors.** CSV/JSON upload only for the contest;
  pulling from Meta/Google/TikTok/Taboola/Everflow/TUNE/CRM/ESP APIs (the `ripperoni`
  HTTP/DAG stack is the fit) → future.

## Graph & semantic

- **`threeTier` graph** (N3 hot + Oxigraph warm + Fuseki cold) for production scale and
  multi-session/multi-user. The contest ships `oneTier` (in-browser N3).
- **Browser vectors are in-memory + IndexedDB-persisted** — `InMemoryVecStore` (cosine)
  with the embeddings persisted by the IndexedDB snapshot layer, matching Dagonizer's
  browser pattern (in-memory vectors + IndexedDB/OPFS; Dagonizer's `store-sqlite` is
  `node:sqlite`, node-only). A `SqliteVecStore` (`wa-sqlite` + `sqlite-vec`) ships as a
  headless/Node-scale persistence option (`vectorStore: 'sqlite'`); its browser wasm path
  is unverified and falls back to in-memory. Native `vec0` KNN (vs the JS cosine scan) is
  the remaining future step there.

## App & ops

- **Shareable persisted view state at scale.** Session state persists in-memory and to
  IndexedDB (fold + graph N-Quads + vector index); an OPFS snapshot and multi-device sync
  are future.
- **Persistent multi-session / multi-user** accounts and storage.
