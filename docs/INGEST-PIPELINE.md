# Leadography — Ingest Pipeline Requirements & DAG Design

> Part of the Leadography doc set ([PRD](./PRD.md) · [TRD](./TRD.md) ·
> [ARCHITECTURE](./ARCHITECTURE.md) · [INGESTION-RESEARCH](./INGESTION-RESEARCH.md)).
> This document is the authoritative specification for the ingest pipeline: the
> tooling standards, the requirements (each with a traceable `REQ-*` id), and the
> Dagonizer DAG topology. Requirements here are grounded in a verified audit of the
> Cartographer (Dagonizer), the SIGIL code-mapping (HammerTime), the noocodec-bot
> ontology, and the shortslop provenance pattern; named symbols and paths are real.

## 0. Status

Live build status for the whole project lives in [STATUS](./STATUS.md). For this pipeline:

- Tooling (§1) is **applied and verified**; the tree type-checks clean.
- The foundation (§5 ontology, §6 schemas) and the mock generators (§3) are **built**.
- The §7–§10 pipeline — vendor adapters, the §9 DAG nodes, enrichment, and dual-graph
  emission — is **not yet built**. The only code touching the runner is the obsolete
  `src/ingestion/*` stub, which does not meet this spec and is retired once the §9 nodes land.

---

## 1. Tooling standards (applied)

The three toolchains are configured to their strictest viable settings. This is the
non-negotiable floor every pipeline file must satisfy.

### 1.1 TypeScript — `tsconfig.json`

Strict beyond `strict: true`: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`noImplicitReturns`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`,
`noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`,
`allowUnreachableCode: false`, `allowUnusedLabels: false`, `strictBuiltinIteratorReturn`,
`useUnknownInCatchVariables`, `noEmitOnError`, `verbatimModuleSyntax`, `isolatedModules`.
`skipLibCheck` stays `true` (documented exception: ~30 linked workspace packages whose
`.d.ts` we do not own).

> Baseline: this surfaces **48 errors** in the current stub (unused imports; `TS4111`
> index-signature access in the `State` classes). Those are stub defects the rewrite
> resolves, not tooling problems.

### 1.2 ESLint — `eslint.config.mjs`

Uses the **full** `@studnicky/eslint-config` substrate ruleset via `createEslintConfig`
(132 src rules incl. the architecture rules `noSuppressionComments`, `singleExport`,
`noTypeAliasing`, `noFreestandingVerbNoun`, `requireOptionsObject`, `entityNamespace`,
`interfaceMustBeContract`, plus the v8 performance rules — and the test/config/example
overrides). The flat-repo adaptation strips the `packages/*/` glob prefix; no rule is
downgraded or disabled. Emitted `.js`/`.d.ts`/`.map` are ignored.

> Baseline: **399 problems** (357 auto-fixable) in the current stub. Note the blanket
> `/* eslint-disable */` in `demo.ts` suppresses the whole file — exactly the
> `noSuppressionComments` violation the rewrite must remove.

### 1.3 json-tology — `JsonTology.create(...)` settings

Strictest viable, with verified semantics ([REQ-SCHEMA-7] enforces these):

| Flag | Value | Why |
| --- | --- | --- |
| `enableStrictGraph` | `true` | Master gate: forces inline-warning + duplicate detection on, and **throws** `SchemaError` on any graph-integrity violation. |
| `enableStrictTypes` | `true` | No loose type acceptance at validation. |
| `enableTypeCast` | **`false`** | No silent coercion. Coercion is the explicit job of the decode edge-guards ([REQ-NORM-2]). |
| `enableDefaults` | **`false`** | No back-filling. Absent values stay explicitly `null` per schema ([REQ-SCHEMA-4]). |
| `enableDuplicateDetection` | `true` | Reject two `$id`s that produce structurally-equivalent shapes. |
| `enableInlineWarnings` | `true` | Reject inline primitive constraints — every constraint lives in a named `$ref` primitive. |
| `enableCanonicalPredicates` | `true` | Shared (flat) predicate IRIs so cross-platform graphs are link-able ([REQ-ONT-5]). |

---

## 2. Foundational principles

- **[P1] No freestanding ingestion code.** Every unit of data ingestion, detection,
  normalization, enrichment, and emission is a **Dagonizer node** wired into a DAG.
  No loose functions invoked imperatively, no per-row `for` loops calling sub-DAGs by
  hand. If it touches ingested data, it is a node with typed outputs and routing.
- **[P2] Finer granularity than the Cartographer.** The Cartographer assumes format is
  pre-labeled and runs one generic normalizer per format. Leadography separates format
  *detection*, decompression *gating*, data-model *introspection*, and per-model
  *ontological* normalization into distinct nodes (§9).
- **[P3] Deterministic, ontology-anchored normalization.** Vendor codes/labels never
  appear in the graph — only canonical IRIs do. Mapping is table-driven (SIGIL pattern).
- **[P4] Fill, never invent.** Carry every field we can legitimately infer or fill, but
  never fabricate a fact. Anything not provided by the source is either derived/inferred
  *with provenance* or left explicitly `null`.
- **[P5] Provenance is mandatory and separate.** Every derived or inferred value records
  how it was produced (provided / derived / inferred) as PROV-O quads emitted to a
  **separate provenance named graph**, never mixed into the data graph.
- **[P6] Explicit nulls and enums.** No `""`, no `[]` placeholder defaults, no implicit
  optionality standing in for "unknown". Unknown is `null`; closed value sets are enums.
- **[P7] The pipeline is the product.** The demo's value is watching messy real-world
  data get resolved. Therefore the mock layer must produce *messy* data and feed it
  through the *same* pipeline a real upload uses (§3).

---

## 3. Mock data generators

- **[REQ-GEN-1] Generators do not feed the DAG.** Mock engines never call ingestion
  nodes directly. They produce **downloadable export files** (the formats real vendors
  emit) that the user inspects, then uploads — exercising the identical upload path.
- **[REQ-GEN-2] No pre-normalization.** Generators emit raw vendor-shaped exports, not
  canonical records. The normalization must happen *in the pipeline*, on upload.
- **[REQ-GEN-3] Deliberately chaotic.** Output is noisy and realistic: missing fields,
  empty/garbage values, inconsistent column names and casings, mixed date formats,
  duplicate and out-of-order rows, occasional bad/corrupt rows. This is what proves the
  pipeline's detection, edge-guarding, and provenance actually work.
- **[REQ-GEN-4] Per-vendor fidelity.** Each generator emits the file shape that vendor
  actually produces (column names, nesting, CSV vs JSON vs NDJSON, optional gzip), per
  [INGESTION-RESEARCH](./INGESTION-RESEARCH.md).
- **[REQ-GEN-5] Inspectable provenance of chaos.** A generator may emit a hidden
  "ground truth" sidecar (not uploaded) so the demo can later show what the pipeline
  recovered vs. what was truly there. Optional, but useful for the demo narrative.

---

## 4. Platform coverage

**[REQ-PLAT-1]** Mock generators and the ontology cover **all** of the following. Each
is a distinct vendor model with its own export shape and field map.

| Category | Platforms | Canonical record kinds produced |
| --- | --- | --- |
| Ad platform | Meta, Google, TikTok, Taboola | `spend_fact`, `click_fact` |
| Affiliate / postback | Everflow, TUNE, CAKE, RedTrack | `postback_fact`, `click_fact` |
| CRM / lead-quality (optional) | HubSpot, HighLevel | `lead_fact`, `quality_fact` |
| ESP / suppression (optional) | Klaviyo, Mailchimp | `quality_fact` |

**[REQ-PLAT-2]** Every platform is represented in the ontology (§5) as a `prov:Agent` /
source, and its fields are mapped to canonical predicates so graphs from different
platforms are joinable ([REQ-ONT-5]).

---

## 5. Ontology layer

Modelled on the **noocodec-bot ontology** (`Iris.ts` + `x-jt-predicate` + `equivalentTo`
+ `predicateFor`) and the **SIGIL** code-mapping (HammerTime
`symbolKindMaps.ts` / `Sigil.ts`).

- **[REQ-ONT-1] Single IRI authority.** A `src/ontology/LeadographyIris.ts` namespace
  holds every class and predicate IRI as `as const` literals under `urn:leadography:`
  (e.g. `LeadClass`, `campaignIdPred`, geo terms). Nothing elsewhere hardcodes an IRI.
- **[REQ-ONT-2] Ontology over the vendor formats.** Build a canonical ontology covering
  all §4 platforms' data models, so heterogeneous vendor rows resolve into one linkable
  graph. Generate the publishable artifact via `jt.toTbox().jsonLdObject()`.
- **[REQ-ONT-3] Table-driven vendor mapping (SIGIL pattern).** Per vendor, a
  `Map<vendorFieldName, canonicalPredicateIRI>` (e.g.
  `src/ingestion/vendorMaps/google-ads.fieldMap.ts`). Model detection is **structural**:
  noocodec's `@noocodec/schema-json` `SchemaValidator.classify` coin-sorts an incoming
  record against the per-vendor json-schemas (§9, stage 5) — no separate signature table.
  Vendor codes/labels appear only in the field-map tables — never in emitted quads.
- **[REQ-ONT-4] External-vocabulary equivalence.** Schema properties bind to well-known
  vocabularies via `x-jt-predicate` and `equivalentTo` (→ `owl:equivalentClass` /
  predicate) where a standard term exists: `schema:` (addressCountry, etc.),
  `geo:` WGS-84 (`lat`/`long`), `prov:` for provenance, `time:`/`xsd:` for temporal.
- **[REQ-ONT-5] Link-ability is a hard requirement.** Because predicates are canonical
  (`enableCanonicalPredicates: true`) and equivalences point at shared external IRIs,
  two graphs (e.g. Meta leads and Google leads both writing `schema:addressCountry`
  with ISO-3166-1 codes) join in SPARQL with no extra mediation. Cross-source identity
  uses `owl:sameAs` / `skos:exactMatch` on shared join keys.
- **[REQ-ONT-6] Deterministic IRIs — identity by construction.** A record's IRI is
  `urn:leadography:<kind>:<Hash.value(requiredFields)>` — `@studnicky/json` `Hash`
  (FNV-1a, key-order-independent, browser-safe) over **only** the schema's `required`
  fields, wired as json-tology `Skolemize.hash` / the `iriFor` on `toQuads`. Structurally
  identical records from any vendor therefore land on the **same** IRI, so identity
  conflicts are impossible and most reification needs no edge ([REQ-LLM-9]).
  Provenance-activity IRIs use the same hash of stable seed parts (the shortslop
  `Provenance.Iri` pattern); never `Date.now()` or random.

---

## 6. Schema layer (json-tology)

- **[REQ-SCHEMA-1] Schemas reflect the ontology data models.** Canonical entities
  (`SpendEntity`, `ClickEntity`, `LeadEntity`, `PostbackEntity`, `QualityEntity`,
  `CampaignEntity`) are json-tology schemas whose `$id`s and property predicates are the
  ontology's IRIs (§5).
- **[REQ-SCHEMA-2] Proper composition.** Use `Compose.*` / `allOf` / `$ref` to share
  common shapes (provenance envelope, geo block, temporal block, source/identity block)
  across record kinds rather than re-declaring fields. Variants (e.g. a strict postback)
  derive via `Compose.pick/omit/required/discriminatedUnion`.
- **[REQ-SCHEMA-3] Named primitives only.** Every constraint lives in a named primitive
  referenced by `$ref` (enforced by `enableInlineWarnings: true`). No inline
  `{ type, minimum }` on a property.
- **[REQ-SCHEMA-4] Explicit nulls, no defaults.** Optional-but-known-absent fields are
  modelled as nullable (`type: ['<t>', 'null']`), not as omitted/optional and not as
  empty-string/empty-array. No schema `default`s (enforced by `enableDefaults: false`).
- **[REQ-SCHEMA-5] Proper enums.** Closed value sets (status, platform, device,
  provenance-kind, currency, …) are `enum` primitives, not free strings.
- **[REQ-SCHEMA-6] Carry-all shape.** Schemas include every field the pipeline can
  legitimately fill via enrichment ([P4]) — full geo block, local-time derivations,
  identity keys — each nullable so "not yet known" is representable without invention.
- **[REQ-SCHEMA-7] Strict registry.** Registered through the strict `JsonTology.create`
  config in §1.3. No `as any` in transforms; no hand-written `UnbrandedType` duplicating
  a schema — derive types with `InferType`.

---

## 7. Normalization edge-guards (encode/decode transformers)

- **[REQ-NORM-1] Transformers are the boundary.** Raw vendor rows enter canonical space
  only through json-tology `Transform.create(Schema, { decode, encode })` codecs — one
  per vendor model. `decode` maps a raw vendor row → canonical shape; `encode` is its
  inverse for round-trip/export.
- **[REQ-NORM-2] Edge-guard, explicitly.** Because `enableTypeCast: false`, the decode
  transformer performs all coercion explicitly (parse numbers, normalize dates to UTC,
  map vendor status strings → canonical enums, trim/normalize ids) and rejects or
  null-marks what it cannot safely coerce. Bad rows surface as captured rejects, never
  silently dropped or coerced into false certainty.
- **[REQ-NORM-3] Normalization is node-bound.** Each per-model normalizer is a Dagonizer
  node ([P1]) that applies its field map (§5) + transformer, then projects to quads via
  `jt.toQuads(Schema, decoded, { iriFor, graphIRI })`.
- **[REQ-NORM-4] No `as any`.** Transformer decode/encode are fully typed against the
  vendor raw type and the inferred canonical type.

---

## 8. Enrichment & provenance

- **[REQ-ENR-1] Enrichment after normalization.** Once a record is canonical, the
  pipeline enriches it (geo, local time, identity joins, derived metrics) — each as a
  node.
- **[REQ-ENR-2] Geo normalizes bidirectionally.** Geo resolution runs both directions:
  - coordinates → country/timezone/locale (reuse Cartographer `ResolveCoordsNode` →
    `GeohashTzMap.lookup`);
  - country/locale code → coordinates (forward direction the Cartographer lacks — it
    sets `lat:0,lng:0`).
- **[REQ-ENR-3] Centroid fallback (must build).** Add a `geo/data/countryCentroids.json`
  table (e.g. from `country-coder` / Natural Earth) so a country/locale-only row gains a
  country-centroid coordinate. Lower-fidelity fallbacks (region/DMA centroid) follow the
  same pattern.
- **[REQ-PROV-1] Three provenance kinds, per field.** Every enriched value is tagged:
  - `provided` — present in the source row;
  - `derived` — computed from another provided field (e.g. country from a locale tag via
    `Intl.Locale(tag).region`);
  - `inferred` — lower-fidelity fill (e.g. centroid coordinate from a country code).
- **[REQ-PROV-2] Separate provenance graph.** Provenance is emitted as PROV-O quads (the
  shortslop `Provenance.activityQuads(...)` pattern) to a **separate** named graph
  (`urn:leadography:graph:provenance`), never into the data graph. Data and provenance
  are independently queryable.
- **[REQ-PROV-3] Never invent.** If neither provided, derivable, nor inferable at an
  acceptable fidelity, the field stays `null`. No placeholder, no guess presented as
  fact ([P4]).
- **[REQ-PROV-4] Activity attribution.** Each enrichment activity records `activityType`,
  the subject IRI, the agent (vendor model / resolver), `generatedAtTime`, and the
  fidelity/`provenanceKind` annotation.

---

## 8a. LLM-assisted classification & enrichment (deterministic-fallback, forced-tool)

The deterministic routes (§5–§8) cannot close every gap: unknown vendors, renamed
columns, free-text statuses and places, ambiguous entity names. An in-browser LLM,
constrained by **forced-tool / structured output**, resolves these as a *gated
fallback* — never the main path, never inventing facts.

**Verified mechanism.** Dagonizer's `GeminiNanoAdapter` (Chrome built-in AI) and
`WebLlmAdapter` (WebGPU) both support schema-constrained output: an `outputSchema`
becomes a `responseConstraint` that forces conformance; `tools` (each with an
`inputSchema`) force `{ tool_calls: [...] }`, decoded via `ToolCallCodec`. Both run
client-side ([FRONTEND](./FRONTEND.md) RT-4). The model may emit an empty
result ("no tool helps") — it can decline.

- **[REQ-LLM-1] Fallback only.** Each deterministic detection/mapping/normalization
  node routes hit → continue; miss / low-confidence (a `PredicateGateNode` threshold)
  → LLM-fallback branch. Deterministic-first is preserved.
- **[REQ-LLM-2] json-tology codecs the LLM boundary.** The LLM boundary is identical to
  the vendor-CSV boundary: `Transform.encode` renders canonical context → prompt input,
  the forced-tool `outputSchema` **is** a json-tology schema, and `Transform.decode` +
  strict `jt.instantiate` edge-guard the tool-call output back into canonical space. The
  LLM is just another wire format behind the same codec — no free-form text enters the
  pipeline.
- **[REQ-LLM-3] Re-validated like raw data.** LLM output is untrusted — it passes
  through the same strict edge-guard (`jt.instantiate`, `enableTypeCast: false`) before
  entering canonical space. Failure → captured reject, never silent acceptance.
- **[REQ-LLM-4] May decline (no forced guess).** Output schemas make `null`/`unknown`
  a valid answer (nullable fields, `enum ∪ null`, empty `tool_calls`). This is the
  structural enforcement of [P4] — the model is never forced to invent.
- **[REQ-LLM-5] Always `inferred` provenance.** Every LLM-derived value emits
  provenance-graph quads (`provenanceKind: inferred`, `agent: <model id>`, tool/output
  schema id, confidence, input hash). It never overrides `provided`/`derived` values
  and never reaches the data graph unvalidated.
- **[REQ-LLM-6] Classify sets, not rows.** The LLM classifies the *distinct* inputs
  (header sets, distinct status/place strings) once → emits a **deterministic mapping
  artifact** → applied deterministically to all rows. Calls are O(distinct), the bulk
  path stays deterministic and reproducible, results are hash-cached (`@studnicky/cache`).
- **[REQ-LLM-7] Human-in-the-loop for high-stakes maps.** Column→canonical mapping
  proposals surface in the schema-mapping panel ([FRONTEND](./FRONTEND.md) S1); user
  confirmation upgrades provenance from `inferred` to provided-by-user.
- **[REQ-LLM-8] One node abstraction — extend `DecisionNode`.** The classify nodes
  extend Dagonizer's `DecisionNode` (`@studnicky/dagonizer/patterns`: `ScalarNode →
  LlmDispatchNode → DecisionNode`), attaching the forced-tool `outputSchema
  { variant: 'schema' }` in `composeRequest` and decoding in `decodeChoice`. Ours adds
  only the gating / caching / provenance wrapper — not a node authored from scratch.
- **[REQ-LLM-9] Entity reification — deterministic first, vector second.** PRIMARY:
  structural identity needs **no edge** — records sharing the same required-field hash
  *are* the same IRI ([REQ-ONT-6]). SECONDARY (only for entities that should link but
  share no key — e.g. campaign / offer / advertiser aliases): port shortslop's
  `EntityCandidateIndex` (cosine over the vector index, §8b) to propose candidates, then
  assert a **reified** `owl:sameAs` via shortslop's `Correlation.assert` — an RDF-star
  edge carrying confidence / reliability / matchStrategy into the correlation +
  provenance graphs. Threshold bands from `CorefConfig` (auto ≥ 0.97; ambiguous
  [0.80, 0.97) → a `DecisionNode` LLM disambiguation; below → no link). An inferred link
  is never silently equal to a deterministic one. Feeds the identity graph
  ([GRAPH-STORE](./GRAPH-STORE.md) §6).
- **[REQ-LLM-10] Cheap, gated decisions — numbered/enum output.** Classifier prompts
  present the candidate data and the allowed classifications as a **numbered / enum
  list**; the model returns only the index or enum member (+ a confidence), never prose.
  Output tokens stay near-constant regardless of candidate count, so in-browser models
  decide fast and cheaply. The forced-tool `outputSchema` *is* that enum — the constraint
  and the cheapness are one mechanism. (Reference: resume-generator's Resumatic
  compose→validate→retry loop and shortslop's classify/route nodes.)
- **[REQ-LLM-11] Retry nodes.** Every LLM node sits in a guarded retry loop (the
  shortslop `BackoffWaitNode` + `RetryPolicyRegistry` pattern: `node → transient →
  backoff → retry → node`), bounded by a `FailurePolicy`. A malformed / non-conforming
  tool-call is `transient` (re-ask once or twice); exhausted retries route to a captured
  reject tagged `unresolved` — never a fabricated value. Deterministic results never
  enter the retry path.

| Stage | Deterministic method | Failure mode | Forced-tool fallback (output schema) |
| --- | --- | --- | --- |
| `detect-model` | `SchemaValidator.classify` coin-sort over vendor schemas | unknown / renamed / novel vendor; `ambiguous` (passCount > 1) | `{ vendorModel ∪ null, recordKind, confidence }` |
| column mapping | per-vendor field-map tables | unmapped / ambiguous columns | `{ column → predicateIRI ∪ null, confidence }[]` → HITL |
| value → enum | status / device maps | free-text, typos, locale variants | distinct value → `enum member ∪ null` (per distinct set) |
| geo (text) | coords→tz, locale→country, centroid | free-text places | `{ country, region, city } ∪ null` → then deterministic geocode |
| identity / **reification** | key precedence + Jaro-Winkler | ambiguous names; scattered entity mentions | `{ sameAs, confidence }`; canonical-entity + typed **reified** edges |
| extraction | structured parsers | data buried in notes/blobs | structured fields from text |

## 8b. Real-time semantic embedding (vector sink)

So the operator can *ask* their data instead of browsing it, every settled record and
reified entity is embedded and indexed in real time — the HammerTime
`vectorSinkSubscriber` → `buildSemanticIndex` pattern, run in-browser.

- **[REQ-EMBED-1] Settle-triggered, off the critical path.** A `vector-sink` subscriber
  listens for an `entity:settled` event emitted after `emit-data-graph` /
  `emit-provenance-graph`. Embedding runs in the worker, decoupled from the ingest
  scatter, so it never blocks row throughput.
- **[REQ-EMBED-2] Embedding text.** Each record/entity renders a deterministic, salient
  `embeddingText` (e.g. "Meta lead · Phoenix AZ · mobile · Auto-Insurance · approved ·
  $50 · 8pm local") that states inferred fields *as* inferred — never as fact.
- **[REQ-EMBED-3] In-browser embedder.** `dagonizer-embedder-transformers` (transformers.js,
  WebGPU/WASM, ~384-dim) or `-web-llm`, lazy-loaded on first embed. WebGPU / single-thread
  WASM only — no `SharedArrayBuffer` ([FRONTEND](./FRONTEND.md) DEPLOY-2).
- **[REQ-EMBED-4] Incremental.** Skip re-embedding when `embedInputHash` (a hash of the
  embeddingText) is unchanged — the HammerTime contentHash pattern; a remap re-embeds
  only changed records.
- **[REQ-EMBED-5] Vector index.** Upsert `{ id, vector, embeddingText, back-ref IRIs }`
  to the semantic store ([GRAPH-STORE](./GRAPH-STORE.md) §8a). Demo: in-memory cosine;
  scale: `sqlite-vec`. Hybrid retrieval (dense cosine ⊕ keyword) per HammerTime
  `hybridSearch`.
- **[REQ-EMBED-6] Drives semantic Q&A.** The index powers the "ask your data" surface
  ([FRONTEND](./FRONTEND.md) S7): NL query → embed → kNN → map fly-to + highlight.

## 9. The ingest DAG topology

The Cartographer (`Dagonizer/examples/the-cartographer/embedded-dags/IngestSourceDAG.ts`)
proves the scatter→ingest→gather shape but is **not granular enough**: it assumes the
format is pre-labeled, handles only gzip, runs one generic per-format normalizer, and
emits no provenance graph. Leadography inserts detection, gating, model-introspection,
ontological normalization, and dual-graph emission as distinct nodes.

### 9.1 Where Leadography is finer than the Cartographer

| Cartographer | Leadography requires |
| --- | --- |
| Format pre-labeled by the seed (`SourcePayload.format`) | `identify-format` node — sniff magic bytes + extension + MIME; format unknown at ingest |
| gzip only, no gate | `decompress-or-skip` gate — `gzip` / `zip` / `none` / `unknown` |
| One generic `FieldMap` normalizer per format | `detect-model` (schema introspection on parsed columns) → **per-model** normalizer sub-DAGs |
| Field rename only; no ontology | Vendor-field → canonical-IRI map + `jt.toQuads()` projection |
| Single shared `validate-event` tail | `validate-canonical` (SHACL) + separate `emit-data-graph` + `emit-provenance-graph` |
| No provenance | Mandatory separate provenance graph emission |

### 9.2 DAG shape

Top-level (scatter over uploaded sources, fold to live aggregates):

```
seed-uploads (pre)
  -> scatter('process-upload', uploads, { dag: 'ingest-upload', gather: 'segment-fold' })
  -> score-segments
  -> summarize -> done
```

`ingest-upload` (the fine-grained per-source DAG):

```
identify-format          (magic bytes / ext / MIME -> csv | json | ndjson | gz | zip | unknown)
  -> decompress-or-skip  (gate: gzip|zip -> decompress; none -> pass; unknown -> rejected)
  -> route-format        (dispatch map -> parse-{csv|json|ndjson})
  -> parse-{csv|json|ndjson}   (text -> parsedRecords; browser-safe, no node:fs)
  -> detect-model        (SchemaValidator.classify coin-sort over vendor schemas ->
                          meta|google|tiktok|taboola|everflow|tune|cake|redtrack|
                          hubspot|highlevel|klaviyo|mailchimp | ambiguous | unknown)
  -> scatter('normalize-record', parsedRecords, { dag: 'normalize-<model>' })
       normalize-<model>:
         route-record-kind
           -> decode-edge-guard      (Transform.create decode; explicit coercion)
           -> project-quads          (jt.toQuads -> data-graph quads)
           -> enrich-geo             (bidirectional; provided|derived|inferred)
           -> enrich-localtime       (IANA zone -> local hour / weekday)
           -> resolve-join-keys      (identity edges)
           -> reify-entities         (LLM fallback: canonical entity + typed reified edges; REQ-LLM-9)
           -> validate-canonical     (SHACL; rejects -> captured, not dropped)
           -> emit-data-graph        (urn:leadography:graph:data)
           -> emit-provenance-graph  (urn:leadography:graph:provenance; PROV-O)
           -> signal entity:settled  (-> vector-sink subscriber: embed + upsert; off critical path)
  -> gather: segment-fold  (bounded O(1) fold into live map aggregates)
```

- **[REQ-DAG-1]** Rejected rows at any stage become inspectable artifacts (Cartographer
  `CaptureErrorNode` pattern), surfaced in the UI for remap — never silently dropped.
- **[REQ-DAG-2]** Browser-safe throughout: no `node:fs`; parsing streams from the
  uploaded `File`/`Blob`. Checkpointing via `IndexedDbCheckpointStore`.
- **[REQ-DAG-3]** Detection nodes (`identify-format`, `detect-model`) are deterministic
  dispatch over signature tables (§5) on the main path; an LLM fallback fires only when
  deterministic confidence is below threshold (§8a), tagged `inferred`.
- **[REQ-DAG-4]** Every LLM node (`detect-model-llm`, mapping, enum, geo-text,
  `reify-entities`) runs in a guarded retry loop (§8a REQ-LLM-11). The `vector-sink`
  subscriber runs off the `entity:settled` event, never inside the scatter critical path
  (§8b).

## 10. Graph emission targets

- **[REQ-GRAPH-1]** Canonical data quads → `urn:leadography:graph:data`.
- **[REQ-GRAPH-2]** Provenance (PROV-O) quads → `urn:leadography:graph:provenance`.
- **[REQ-GRAPH-3]** Per-upload/per-platform partitioning via additional named graphs as
  needed; identity edges (`owl:sameAs`) link records across platform graphs.
- **[REQ-GRAPH-4]** Storage via `TieredGraphStore` — `oneTier` (N3, browser) for the
  demo; `threeTier` for production. Same adapter interface.

## 11. Next steps

Done: `LeadographyIris.ts` + the canonical ontology and entities ([REQ-SCHEMA-*],
composition / enums / explicit nulls / named primitives, no `UnbrandedType` / `as any`);
the mock generators to [REQ-GEN-*] (chaotic, downloadable, configurable-count, not DAG-fed);
the tree compiles clean. Remaining, in dependency order:

1. Per-vendor coin-sort json-schemas + field-map tables + decode codecs (`src/adapters/<platform>/`,
   REQ-ONT-3 / REQ-NORM-*), starting with 2–3 platforms.
2. Wire deterministic record IRIs (REQ-ONT-6, `Hash` over `required` via `Skolemize.hash`/`iriFor`)
   and publish/load the TBox; hoist the stray `urn:leadography:` literals in `src/semantic/` into
   `LeadographyIris` (REQ-ONT-1).
3. The centroid table (`countryCentroids.json`) + bidirectional geo enrichment with provenance
   (REQ-ENR-2/3); the `src/time/` Intl currency/number module.
4. Implement the §9 DAG as Dagonizer nodes (`src/nodes/`) + the scatter/gather wiring + the
   `segment-fold`, then retire the freestanding `src/ingestion/*` stub.
5. The greenfield scoring metrics (§4 scoring) and the LLM-assisted layer (§8a, `src/llm/`).
6. Semantic wiring (§8b): `embeddingText`, incremental embed, hybrid search, `vector-sink`.
