# Leadography — Conventions & Structure

> The original reuse manifest, greenfield list, and phased build order are complete —
> git history is the record. What remains here is the evergreen guidance that still
> governs work: how we test, and the current folder layout. Open work is in
> [STATUS](./STATUS.md); its execution DAG is in [PARALLEL-WORK](./PARALLEL-WORK.md).

## Testing

Light by design. **Behavioural API tests only — never internals.** Tests are written as
**regression tests, after a module is complete**, never ahead of it.

- **Scenario runners.** One runner per module iterates an explicit case set —
  **happy / edge / error** — over the module's *public* API and asserts observable
  behaviour (inputs → outputs / emitted quads / routed output port).
- **No internal tests.** Private helpers, intermediate state, and implementation details
  are not tested — only the contract.
- **What gets a runner.** Pure math (scoring, `Hash`, geohash/centroid); the per-vendor
  decode edge-guard codecs (valid / malformed / missing rows); the coin-sort
  `detect-model`; the deterministic-IRI minter (same input → same IRI); schema annotation
  presence (every field has a `description`; LLM schemas have `examples`); and the
  end-to-end ingest scenario (upload → pockets) as the top-level regression.
- **Out of scope.** No coverage targets, no internal unit sprawl, no pre-completion tests.

## Folder structure

Organized by function (domain modules · dags · orchestrators). Ported code is colocated
in its functional home and brought to standard — after which it is simply our code.

```
src/
  ontology/        # LeadographyIris + ontology assembly + jt.toTbox() publish
  entities/        # json-tology canonical schemas (fully description-annotated)
  schemas/         # primitives (named, annotated) + blocks + config schema
  adapters/<platform>/  # owned per-platform ingest module: json-schema (coin-sort) · fieldMap · codec
  geo/             # geo decoder (GeohashTzMap…) + centroid + bidirectional enrich
  dimensions/      # geohash/h3 encoders + time bucketers
  time/            # local-time + Intl currency/number normalization
  scoring/         # internal/ (stimulus math) + greenfield metrics + composite
  drilldown/       # analyzer/grouper/matchers/rules
  coinsort/        # schema-json coin-sorter + induction (detect-model)
  graph/           # N3 store + named graphs + provenance + IRI minting
  semantic/        # embeddingText + vector index + hybrid search + reify
  llm/             # DecisionNode subclasses + the six output schemas (description + examples)
  nodes/           # DAG node implementations (detection / normalize / enrich / score / graphio)
  dags/            # DAG state types + service bag (graphStore, vecStore, llm, embedder, config)
  orchestration/   # composition root: Dagonizer instance, registration, worker entry, runner, recalc
  generators/      # chaotic mock generators + stream download
  myrm/            # ReAct loop (MyrmStep) + capability registry (MyrmCapabilities) + MyrmActions
  app/             # React SPA — machine/ (FSM) · runtime/ · worker/ · map/ · myrm/ · react/
```
