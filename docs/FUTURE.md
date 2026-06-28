# Leadography — Future Expansion (out of scope for the contest)

> The register of deliberately-deferred work. Anything cut from the contest build to keep
> it shippable is recorded **here**, not silently dropped. This consolidates and extends
> the [PRD](./PRD.md) "Phase 2" and [ARCHITECTURE](./ARCHITECTURE.md) §9 roadmap. Items
> here are post-submission; the core build does not depend on any of them.

## Pipeline & data

- **Live FX currency conversion.** The contest build *normalizes / parses* localized
  numbers and currency with `Intl` (hardcoded, IANA-style math, no network); converting
  between currencies needs live/periodic exchange rates → future.
- **ZIP decompression.** The build supports gzip via the native `DecompressionStream`;
  `.zip` archives (need `fflate` or similar) → future.
- **Direct platform & postback connectors.** CSV/JSON upload only for the contest;
  pulling from Meta/Google/TikTok/Taboola/Everflow/TUNE/CRM/ESP APIs (the `ripperoni`
  HTTP/DAG stack is the fit) → future.

## Graph & semantic

- **`threeTier` graph** (N3 hot + Oxigraph warm + Fuseki cold) for production scale and
  multi-session/multi-user. The contest ships `oneTier` (in-browser N3).
- **Persistent vector store** — `sqlite-vec` (vec0) via wa-sqlite. The contest ships an
  in-memory cosine index (ported shortslop `InMemoryVecStore`).
- **Comunica swap** for richer SPARQL (UNION / FILTER / property paths) if the
  archivist-style n3 basic-graph-pattern queries prove insufficient.
- **64-bit structural hash.** `@studnicky/json` `Hash` is FNV-1a 32-bit (~4B buckets) —
  ample for demo scale; subclass to a 64-bit variant if ingest volumes make
  required-field-tuple collisions a real concern.

## Intelligence

- **Anomaly alerting + Slack/Discord delivery.**
- **Richer narrative / persona contextualization** (`sybil`), strictly downstream of and
  gated by the deterministic evidence.
- **Automated holdout / retest suggestions**, creative-angle correlation, landing-page
  change diffs against performance shifts.

## App & ops

- **Resumable large-import DAG runs with HITL gates** (the checkpoint stores support it;
  not wired for the demo).
- **Shareable persisted view state at scale.** Session state persists in-memory and to
  IndexedDB (fold + graph N-Quads + vector index; REMEDIATION P7); an OPFS snapshot and
  multi-device sync are future.
- **Persistent multi-session / multi-user** accounts and storage.
