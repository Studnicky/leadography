# Leadography — End-to-End Audit Charter & Test Matrix

> The plan of record for a full functional + design + UX + performance + meaning
> audit of Leadography against the [CHALLENGE](./CHALLENGE.md), [PRD](./PRD.md),
> and [TRD](./TRD.md). This document defines **what is tested, against which
> criteria, and how**. Findings are appended to [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md)
> as the audit runs — this file is the matrix; that file is the log.
>
> Every control surface, display surface, and functional component in the app is
> in scope. Every UI toggle/configuration is tested with an explicit expectation.
> Any surface that is even remotely ambiguous about what it does — or that a user
> with **no affiliate/media-buying experience** cannot immediately understand — is
> a finding for remediation, not a pass.

## 1. How to run

| Step | Command / action |
| --- | --- |
| Dev server | `npm run dev` → Vite. Served at `http://localhost:5173/` (first free port; was `5176` when this doc was written). |
| Production parity | `npm run build` then `npm run preview`. |
| Typecheck (both) | `npm run typecheck` **and** `npm run typecheck:app` — both required; the node config excludes `src/app`. |
| Unit tests | `npm test`. |
| Driving the UI | Chrome automation (`mcp__claude-in-chrome__*`): navigate to the dev URL, drive controls, read console (`read_console_messages`), inspect state via `javascript_tool`, screenshot only to verify visual layout. |
| Sample data | Use the in-app **Demo Data** generator (left rail) — select platforms, set rows, **Gen & Ingest**. No external files needed. |

## 2. Audit criteria

Every surface is scored on the six lenses below. A surface "passes" only if it
clears **all applicable** lenses. Partial = finding.

| # | Lens | Question | Anchors to |
| --- | --- | --- | --- |
| C1 | **Functionality** | Does it do what it claims, end to end, without error? | CHALLENGE "functional execution" |
| C2 | **Design** | Is it visually coherent, consistent with the theme, and polished — not a raw control? | PRD "operator tool, not a mockup" |
| C3 | **Performance** | Is it responsive? Does ingest stream to the map? No jank/freeze at demo scale? | PRD core pipeline §; TRD risks |
| C4 | **UX / intuitiveness** | Can a **non-industry** user tell what it is and what to do — immediately, without a manual? | PRD "understands the product in under five minutes" |
| C5 | **Help / Myrm** | Is there help where needed, and can **Myrm** explain and *drive* this surface? | PRD "ask like a meteorologist"; user requirement |
| C6 | **Meaning** | Does this surface advance a stated claim (truth layer, hidden waste/scale, evidence-backed)? Or is it noise? | PRD thesis; CHALLENGE "problem selection" |

### Scoring per lens

`PASS` · `WARN` (works but ambiguous/rough — remediate) · `FAIL` (broken, missing,
or incomprehensible to a non-industry user). A `WARN` or `FAIL` on **any** lens
produces a finding.

### Finding severity

| Severity | Definition |
| --- | --- |
| **S0 Blocker** | Breaks the demo or a core PRD claim; data wrong; crash. |
| **S1 High** | A non-industry user cannot understand a primary surface; a tool is unreachable by Myrm; a claim is unsupported. |
| **S2 Medium** | Ambiguous label/units, missing legend/help, jargon on a secondary surface. |
| **S3 Low** | Polish, consistency, accessibility nits. |

## 2a. Architectural principles (enforced in every fix)

These are non-negotiable design rules the audit checks for and every remediation
must honor:

- **Guarantee validity at the source, not with try/catch downstream.** If a call
  on our own data can fail, the input contract is wrong. Fix it at the trust
  boundary (ingestion normalizes + validates deterministically) so downstream
  code calls directly. A `try`/`catch` wrapping our own deterministic code is a
  symptom of a missing upstream guarantee.
- **No shim/wrapper/indirection layers.** No `verbNoun` wrapper functions
  (`tryToQuads`, `tryForRecord`, `tryParse`…), no `with*` adapter shims, no
  pass-through indirection. Call the real API; if it needs safer inputs, make the
  inputs safe upstream.
- **Validation via non-throwing result APIs.** Use json-tology `validate()` /
  `is()` (return results, never throw) at the boundary to classify accept/reject
  deterministically — not `instantiate()` wrapped in try/catch.
- **Domain classes with `noun.verb()`; FSM dispatchers are thin orchestrators.**
  Logic lives in idiomatic domain modules the dispatchers invoke; reducers/handlers
  route, they don't compute.
- **Fix at the source, never suppress.** Errors/warnings/logs surface real
  defects — resolve the cause; never silence (see logging findings F-RT-1/4/5).

## 3. Hard requirements (from the brief)

These are pass/fail gates beyond per-surface scoring. Each has a cross-cutting
test case in §5.

- **R1 — Comprehension.** A first-time, non-industry user understands the product
  in < 5 minutes (PRD success criteria).
- **R2 — Three findings.** The app surfaces ≥ 3 non-obvious findings from the
  sample dataset (PRD success criteria).
- **R3 — Evidence.** Every flagged pocket/recommendation traces to concrete
  numbers (PRD success criteria).
- **R4 — Legend.** Every encoded visual (tier color, node size, arc, heatmap,
  trips, drilldown scope) has a comprehensible on-screen legend/key.
- **R5 — Myrm drives everything.** Every tool/integration/control is reachable
  and driveable by Myrm so it can run the entire onboarding and demo.
- **R6 — Onboarding memory.** Myrm has **persistent (localStorage) memory** of
  whether the user has completed onboarding, and **drives** onboarding —
  telling the user what to do, how to use the app, and what each tool is for in
  relation to the challenge/PRD goals.
- **R7 — No unexplained jargon.** Every domain term on a primary surface is
  defined inline, on hover, or via Myrm (CPL, RPC/RPL, ROAS, daypart, postback,
  pocket, tier, reify, geohash/H3, predicate, cadence, contamination, sigma, CV,
  Kalman, holdout, vector/embedding).

## 4. Test matrix

Surfaces are grouped by area. Each row is one testable surface with a stable ID.
The audit run visits every ID, scores it against C1–C6, and appends a finding to
[AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md) for any non-PASS. **Ambiguity risk**
columns are the enumeration's pre-assessment — the run confirms or revises.

Legend for the **Myrm** column: ✅ driveable today · 🟡 read/narrate only ·
❌ not reachable by Myrm (R5 gap).

### 4.1 Left rail — ingest, demo, tuning (`L-*`)

| ID | Surface | Type | Expected behavior / meaning | Help today | Ambiguity | Myrm | Test method |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L-1 | Pipeline status section | display | Appears on ingest; container for phase rows | none | low | ❌ | Upload a file; watch sidebar top |
| L-2 | Loading progress row | display | `processed / total rows` during load | none | low | ❌ | Upload; watch counter |
| L-3 | Map-ready banner | display | `recordCount` once aggregates flow | none | low | ❌ | Complete load phase |
| L-4 | Reifying progress row | display | batches reified | none | **med** — "Reifying" internal term | ❌ | Watch after loading |
| L-5 | Embedding progress row | display | vectors embedded | none | **med** — "vectors" jargon | ❌ | Wait for reify to finish |
| L-6 | Index-ready banner | display | ask/insights enabled | none | low | ❌ | Complete full ingest |
| L-7 | Upload accordion + Help | functional | Toggle section; Help → Myrm explains upload | Myrm explain | low | 🟡 | Click label + HelpCircle |
| L-8 | File drop zone | control | Drag/click; `.csv .json .ndjson .jsonl .gz` | none | low | ❌ (R5 gap) | Drop a CSV |
| L-9 | Record count / cap readout | display | `recordCount / cap` | none | med — "cap" unexplained | ❌ | Upload data |
| L-10 | Per-upload ingest list | display | per-upload accepted · rejected | none | med — uploadId suffix cryptic | ❌ | Upload a file with bad rows |
| L-11 | Source-confirm section | display | appears when confirm pending | none | low | ❌ | Upload recognizable vendor |
| L-12 | Detected-source info | display | `file — model (recordType) · conf%` | none | med — "record type" jargon | ❌ | Observe before confirming |
| L-13 | Vendor model override select | control | 13 vendor options; override detection | none | **high** — vendor names need domain | ❌ | Change dropdown |
| L-14 | Confirm Source button | control | `CONFIRM_SOURCE` unblocks pipeline | none | low | ❌ | Click after choosing |
| L-15 | Schema-mapping section | display | per-upload column→predicate form | none | **high** — "predicates" is RDF jargon | ❌ | Upload unrecognized columns |
| L-16 | Mapping file/vendor display | display | file name + best guess | none | low | ❌ | Upload partially-known file |
| L-17 | Column-predicate table | display | Column / Predicate / Conf headers | none | **high** — "Predicate"/"Conf" jargon | ❌ | Inspect table |
| L-18 | Per-column predicate select | control | 24 IRI predicates + skip | none | **high** — raw IRIs, no human labels | ❌ | Change a mapping |
| L-19 | Confidence display | display | per-column conf% | none | med — "Conf" unexplained | ❌ | Observe values |
| L-20 | Confirm Mapping button | control | `CONFIRM_MAPPING` with resolved dict | none | low | ❌ | Click after review |
| L-21 | Demo Data accordion + Help | functional | Toggle; Help → Myrm explains | Myrm explain | low | 🟡 | Click label + Help |
| L-22 | Platform MultiSelect | control | choose generator platforms | none | med — platform names need domain | ❌ | Select platforms |
| L-23 | Per-platform format select | control | csv/json/ndjson per platform | none | low | ❌ | Change format |
| L-24 | Per-platform weight input | control | row allocation weight | none | **high** — "%" of what? sum to 100? | ❌ | Change number |
| L-25 | Total rows slider | control | 0–50000 step 500 | none | low | ❌ | Move slider |
| L-26 | Total rows value | display | current count | none | low | ❌ | Move slider |
| L-27 | Gzip output checkbox | control | `.gz` on download | none | low | ❌ | Toggle + Download |
| L-28 | Target countries MultiSelect | control | bias geo distribution | none | low | ❌ | Select countries |
| L-29 | Download button | control | `GENERATE_DOWNLOAD` | none | low | ✅ export-download (data only) | Configure + click |
| L-30 | Gen & Ingest button | control | `GENERATE_INGEST` into pipeline | none | low | ❌ (R5 gap) | Configure + click |
| L-31 | Signals & Blank-Fill accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | med — "pocket score"/"signal" | 🟡 | Click Help |
| L-32 | cadence enabled | control | toggle cadence in composite (def true) | title attr | **high** — "cadence signal" opaque | ✅ tune-config | Uncheck; Apply |
| L-33 | cadence weight | control | 0–1, def 0.20 | title attr | **high** — "erratic traffic" model opaque | ✅ tune-config | Slide; Apply |
| L-34 | contamination enabled | control | def true | title attr | **high** — domain term | ✅ tune-config | Uncheck; Apply |
| L-35 | contamination weight | control | 0–1, def 0.25 | title attr | **high** — Kalman spike | ✅ tune-config | Slide; Apply |
| L-36 | delayedValue enabled | control | def true | title attr | med | ✅ tune-config | Uncheck; Apply |
| L-37 | delayedValue weight | control | 0–1, def 0.10 | title attr | med | ✅ tune-config | Slide; Apply |
| L-38 | monetization enabled | control | def true | title attr | low | ✅ tune-config | Uncheck; Apply |
| L-39 | monetization weight | control | 0–1, def 0.30 | title attr | low | ✅ tune-config | Slide; Apply |
| L-40 | platformTruth enabled | control | def true | title attr | **high** — internal jargon | ✅ tune-config | Uncheck; Apply |
| L-41 | platformTruth weight | control | 0–1, def 0.20 | title attr | **high** | ✅ tune-config | Slide; Apply |
| L-42 | suppression enabled | control | def true | title attr | med — email-marketing term | ✅ tune-config | Uncheck; Apply |
| L-43 | suppression weight | control | 0–1, def 0.15 | title attr | med | ✅ tune-config | Slide; Apply |
| L-44 | validity enabled | control | def true | title attr | med | ✅ tune-config | Uncheck; Apply |
| L-45 | validity weight | control | 0–1, def 0.30 | title attr | med | ✅ tune-config | Slide; Apply |
| L-46 | Blank fill slider | control | 0–90% of optional fields left empty (generator) | none | **high** — lives in Signals but drives generator; name ambiguous | ❌ | Slide; generate |
| L-47 | Duplicate Detection accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | low | 🟡 | Click Help |
| L-48 | Review threshold | control | corefAmbiguousMin, def 0.6 | title attr | **high** — "cosine"/"LLM disambiguation" | ✅ tune-config | Slide; ingest dups |
| L-49 | Auto-match confidence | control | corefAutoThreshold, def 0.9 | title attr | **high** — "cosine similarity" | ✅ tune-config | Slide; ingest dups |
| L-50 | AI Verification accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | low | 🟡 | Click Help |
| L-51 | AI verification threshold | control | llmConfidenceThreshold, def 0.7 | title attr | med — direction counter-intuitive | ✅ tune-config | Set 1.0; ingest |
| L-52 | Performance accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | low | 🟡 | Click Help |
| L-53 | Batch size max | control | def 2000 | title attr | **high** — "scatter batch" internal | ✅ tune-config | Set 100; ingest |
| L-54 | Batch size min | control | def 250 | title attr | **high** | ✅ tune-config | Set 1; ingest |
| L-55 | Record clamp max | control | FIFO ring max, def 200000 | title attr | **high** — overlaps Memory Limit | ✅ tune-config | Set low; ingest |
| L-56 | Record clamp min | control | def 10000 | title attr | **high** | ✅ tune-config | Set low; ingest |
| L-57 | Vector store select | control | memory/sqlite; sqlite ⇒ re-embed | title attr | **high** — wasm/IndexedDB terms; no re-embed warning | ✅ tune-config | Switch; Apply |
| L-58 | Source Evaluation accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | low | 🟡 | Click Help |
| L-59 | Baseline max | control | def 50 | title attr | **high** — "baseline series" | ✅ tune-config | Set 5; ingest |
| L-60 | Bucket count | control | def 288 | title attr | **high** — meaningless w/o width | ✅ tune-config | Set 12; ingest |
| L-61 | Bucket ms | control | def 300000 (5 min) | title attr | **high** — raw ms, not humanized | ✅ tune-config | Set 60000; ingest |
| L-62 | CV threshold | control | def 0.5 | title attr | **high** — "CV"; label typo "Cv"; direction unintuitive | ✅ tune-config | Set 0.9; ingest |
| L-63 | Drift sigma | control | z-score, def 2.0 | title attr | **high** — "sigma"/"z-score" | ✅ tune-config | Set 0.5; ingest |
| L-64 | Min baseline samples | control | def 5 | title attr | **high** — "evaluation nodes" | ✅ tune-config | Set 1; ingest |
| L-65 | Spike contamination max | control | def 0.5 | title attr | **high** — Kalman | ✅ tune-config | Set 0; ingest |
| L-66 | Spike contamination slope | control | def 0.05 | title attr | **high** — gradient param | ✅ tune-config | Set 1.0; ingest |
| L-67 | Tier Thresholds accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | low | 🟡 | Click Help |
| L-68 | Poison floor | control | def 0.3 | title attr | med — domain term, but outcome linked | ✅ set-thresholds | Set 0.8; ingest |
| L-69 | Watch floor | control | def 0.5 | title attr | med — "band" concept | ✅ set-thresholds | Adjust; observe |
| L-70 | Scale floor | control | def 0.75 | title attr | med — "scale" = increase spend | ✅ set-thresholds | Set 0.99; observe |
| L-71 | Vector Collection accordion + Help | functional | Toggle; Help → Myrm | Myrm explain | med — opaque to non-ML | 🟡 | Click Help |
| L-72 | Vector collection text input | control | partition name, def `leadography-records` | title attr | **high** — ML terms; no re-embed warning | ✅ tune-config | Change; Apply |
| L-73 | Apply button | control | `RETUNE` re-scores | none | low | ✅ retune | Change knob; Apply |
| L-74 | Reset button | control | defaults + RETUNE; **no confirm** | none | med — destructive, no confirm | ❌ | Click Reset |
| L-75 | Memory limit slider | control | `SET_CAP`; caps retained records | none | **high** — duplicates recordClampMax via different event | ❌ | Set 10k; upload 50k |
| L-76 | Memory limit readout | display | `recordCount / cap` | none | low | ❌ | Upload |
| L-77 | Adaptive default footnote | display | computed clamp default | none | med — "adaptive" unexplained | ❌ | Read |
| L-78 | Clear data button | control | arms confirm | none | low | ❌ (forbidden to Myrm) | Click |
| L-79 | Clear confirm prompt | display | "Remove all ingested records?" | none | low | ❌ | Click Clear |
| L-80 | Confirm clear | control | `CLEAR` wipes records | none | low | ❌ | Confirm |
| L-81 | Cancel clear | control | dismiss | none | low | ❌ | Cancel |

### 4.2 Map & overlays (`M-*`)

| ID | Surface | Type | Expected behavior / meaning | Legend today | Ambiguity | Myrm | Test method |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M-01 | Ocean backdrop | display | dark world fill | none | low | ❌ | Load app |
| M-02 | Country polygons | display | political outlines | none | low | ❌ | Load app |
| M-03 | Heatmap — scale | display | green density of scale pockets | **none** | **high** — no label/legend | ❌ | Ingest scale pockets |
| M-04 | Heatmap — poison | display | red density of poison pockets | **none** | **high** — indistinguishable from scale | ❌ | Ingest poison pockets |
| M-05 | Pocket nodes | functional | one circle/pocket; color=tier, size=√count; click→select+drilldown | **none** | **high** — 4 tier colors, size meaning, inferred vs confirmed all unexplained | 🟡 navigate/select | Click a node |
| M-06 | Proximity arcs | display | nearest-neighbor links (≤5°) — NOT flow | none | **high** — implies causality/flow | ❌ | Load clustered pockets |
| M-07 | Selected highlight ring | display | white ring on selection | n/a | low | 🟡 via select | Click node |
| M-08 | Timeline centroid burst | display | time-bucket centroids fade with cursor | none | **high** — animated, unlabeled | ❌ | Load timeline; play |
| M-09 | Drilldown scope overlay | display | cyan = drilldown result scope | none | **high** — cyan dots unexplained | 🟡 via open-drilldown | Click pocket |
| M-10 | Trips motion layer | display | click→lead animated arcs | none | **high** — jargon, no legend | 🟡 REQUEST_TRIPS? | Toggle trips |
| M-11 | 2D/3D toggle | control | MapView ↔ _GlobeView; reframes camera | none | med — label shows target mode | ✅ set-map-mode | Click |
| M-12 | Daypart scrubber | control | filter to pocket-local hour | none | **high** — "local" whose tz?; slider at 0 when cleared | ❌ (R5 gap) | Drag slider |
| M-13 | Trips toggle | control | load/hide trips | none | **high** — "click→lead motion" jargon | ❌ (R5 gap) | Click |
| M-14 | Timeline — load | control | `REQUEST_TIMELINE` | none | med — what timeline shows unexplained | ❌ (R5 gap) | Click |
| M-15 | Timeline — transport | control | play/pause/stop/seek over date range | none | **high** — emoji icons, no aria-labels | ❌ (R5 gap) | Play; scrub |
| M-16 | Toast / notifications | display+func | anomaly toasts; click → fly-to + Anomalies tab | none | med — color severity unlabeled | 🟡 (anomaly-driven) | Trigger anomaly |

### 4.3 Bottom tabs (`B-*`)

Full per-surface rows live in the enumeration; the audit run visits **every**
`B-001 … B-088`. Summarized here by tab with the must-test surfaces and the
ambiguity hotspots that are pre-flagged findings.

| ID range | Tab | Must-test surfaces | Pre-flagged ambiguity (test → likely finding) | Myrm |
| --- | --- | --- | --- | --- |
| B-001–B-029 | **Pockets** + EvidenceView | tier badges P/S/U/W, pocket row click→drilldown, evidence dl (Tier/Confidence/Sample/Threshold), signals (CPL/RPL/margin/spend/clicks/leads/approved-rate), narrative | **P/S/U/W has no legend**; **score is the sort key but never displayed**; "Threshold" shows raw rule key (`cpl_floor`); no benchmarks on metrics; no empty-state guidance | 🟡 evidence/explain-pocket; narrative ✅ |
| B-030–B-040 | **Insights** (Ask) | NL query input, Ask button, semantic hits (id/score/text), insight presets, result table | "Ask" unexplained; hits show raw IRIs + cosine scores; **result heading uses internal preset ID not the clicked label**; no empty/loading state for catalog | 🟡 show-search/show-insight/insight-rows |
| B-041–B-055 | **Drilldown** | empty/loading state, close-scope, tree (Group/Records), expand toggles, group-order picker, ▲/▼ reorder, Re-group | **no signal metrics in tree (only Records)**; raw camelCase property names; "Close drilldown scope" jargon; "(other)" bucket opaque; ▲/▼ no aria-labels | ✅ open-drilldown/set-group-by |
| B-056–B-062 | **Rejects** | heading+count, empty, row (index/reason/JSON/uploadId) | "Rejected" by what? reasons are raw codes; **raw JSON dump is developer-facing**; **50-row cap is silent**; no grouping by reason | ✅ explain-bad-data (read) |
| B-063–B-069 | **Data Gaps** | heading, empty, surface warnings, per-pocket gaps, low-sample badge | "Data gap"/"surface" undefined; `gap.signal` raw field name; raw pocketIds; no severity ordering | ❌ (narrate only) |
| B-070–B-078 | **Anomalies** | heading+count, severity sections, anomaly item (pocketId/metric/category/reason) | **detection method (z-score) invisible**; raw pocketId not cross-linked; **no action/next-step** | 🟡 list-anomalies (read) |
| B-079–B-088 | **Experiments** | heading, 3 run buttons (holdout/creative/landing), loading, result table | **all 3 analyses undocumented**; "holdout"/"correlation"/"diff" jargon; dynamic raw column names; **second run silently destroys first** | ✅ run-experiment |

### 4.4 Myrm assistant (`Y-*`)

| ID | Surface | Type | Expected | Help | Ambiguity | Test method |
| --- | --- | --- | --- | --- | --- | --- |
| Y-01 | Chat tab | tab | multi-turn conversation + sprite | none | low | Ask a question |
| Y-02 | Config tab | tab | LLM backend settings | none | med — no "do this first" cue | Open tab |
| Y-03 | Reasoning tab | tab | last entry's step transcript | none | med — only last entry | Ask, then open |
| Y-04 | Chat input | input | free-text prompt | placeholder only | med — no example prompts | Type |
| Y-05 | Send button | control | submit; disabled when empty/pending | none | low | Click |
| Y-06 | Clear memory button | control | clears conversation + worker session graph | none | **high** — "memory" ambiguous; not pipeline data | Click |
| Y-07 | Sprite / mood | visual | mood reflects state (15 reachable of 17) | none | med — 2 dead moods | Trigger states |
| Y-08 | Degraded banner | alert | shown when no LLM | inline hint | low | Open w/o LLM |
| Y-09 | Backends collapsible | section | provider list + status | none | low | Toggle |
| Y-10 | Provider status badge | badge | Ready/Needs key/Needs download | none | med — no download link | View w/o Ollama |
| Y-11 | API key input | input | save to localStorage; recheck on blur | none | **high** — no validation/format/link | Enter key |
| Y-12 | Ollama model input | input | save model name | none | **high** — no validation/model list | Enter model |
| Y-13 | Active Backend select | control | choose provider / No LLM | inline note | med — empty if none ready | Select No LLM |
| Y-14 | Re-check button | control | re-probe backends | none | low | Click |
| Y-15 | Reasoning transcript | list | thought + `→ capability` per step | none | med — last response only | Ask multi-step |

**Capability registry (`Y-CAP-01…24`)** — 12 query + 12 command. The audit run
drives each through chat and confirms it executes and grounds. Note: registry has
**24** capabilities, not the 23 documented in STATUS (the 12th query is
`explain-bad-data`).

Queries: `evidence, drilldown, provenance, semantic-search, insight-rows,
list-insights, list-pockets, describe-schema, list-anomalies, explain-pocket,
trace-lineage, explain-bad-data`.
Commands: `navigate, select, open-drilldown, set-group-by, set-map-mode,
show-insight, show-search, tune-config, set-thresholds, retune, export-download,
run-experiment`.

## 5. Cross-cutting requirement tests (`X-*`)

These verify the §3 hard requirements. Each is a scripted run, not a single
control.

| ID | Requirement | Procedure | Pass criteria |
| --- | --- | --- | --- |
| X-LEGEND | R4 | Load demo data; inspect map with no prior knowledge | A visible key explains tier colors, node size, arcs, heatmaps, trips, cyan scope. Currently **none exists** → expected FAIL. |
| X-ONBOARD-MEM | R6 | Fresh profile → use app → reload. Check `localStorage` for an onboarding-complete flag; confirm greeting does **not** re-fire after completion | A persistent flag exists; Myrm distinguishes first-run from returning. Currently **no such flag** (only `greetedRef` useRef, reset every load) → expected FAIL. |
| X-ONBOARD-DRIVE | R6 | First run with no data | Myrm proactively explains the goal, walks the user through upload/demo → score → map → ask, and explains each tool's purpose vs the PRD. Currently a one-shot greeting only → expected FAIL. |
| X-MYRM-COVERAGE | R5 | For every tool in the coverage matrix (§6), ask Myrm in chat to operate it | Each tool is driveable. Known ❌ gaps: file upload, demo-gen/Gen&Ingest, schema-confirm, source-confirm, daypart scrubber, trips toggle, theme switcher, tab-navigation (Anomalies/Rejects/Data-Gaps), LLM-backend config, clear-data. |
| X-COMPREHEND | R1 | Non-industry persona walks the app for 5 min using only on-screen text + Myrm | Persona can state what the tool does, read the map, and find one insight. |
| X-3FINDINGS | R2 | Gen & Ingest demo bundle (seed 1337, ~500) | ≥ 3 non-obvious findings surfaced (scale/poison pockets, anomalies). |
| X-EVIDENCE | R3 | For each flagged pocket, open EvidenceView | Every flag shows tier + confidence + sample + the numeric reason. |
| X-JARGON | R7 | Collect every domain term shown; check for inline/hover/Myrm definition | No primary-surface term is undefined. |
| X-PERF | C3 | Ingest 50k rows; observe streaming + map at zoom | Map populates incrementally; no freeze; layer count manageable. |
| X-THEME | C2 | Confirm a runtime theme switcher exists | A user-facing theme control exists (currently `SET_THEME` only fires at init → expected FAIL/finding). |
| X-DEADCODE | C1 | Confirm orphaned components | `DataControlsPanel.tsx` and `LlmSettingsPanel.tsx` appear orphaned — confirm and remove or wire. |

## 6. Tool → Myrm coverage matrix (R5 gate)

✅ driveable · 🟡 narrate-only · ❌ gap (remediate so Myrm can drive the demo).

| Tool / integration | Status | Capability |
| --- | --- | --- |
| File upload | ❌ | — (non-destructive guard forbids) |
| Demo generator + Gen & Ingest | ❌ | — |
| Schema-mapping confirm | 🟡 | narrate only |
| Source-type confirm | 🟡 | narrate only |
| Signals / thresholds / sourceEval / identity / llm / performance / vectorCollection | ✅ | tune-config, set-thresholds |
| Re-score | ✅ | retune |
| Map 2D/3D | ✅ | set-map-mode |
| Aggregate group-by | ✅ | set-group-by |
| Daypart scrubber | ❌ | — |
| Trips toggle | ❌ | — |
| Theme switcher | ❌ | — (no control exists either) |
| Fly-to / select pocket | ✅ | navigate, select |
| Drilldown (open + read) | ✅ | open-drilldown, drilldown |
| Export / download | ✅ | export-download |
| Run experiment | ✅ | run-experiment |
| Insights (show + read) | ✅ | show-insight, insight-rows, list-insights |
| Semantic search (show + read) | ✅ | show-search, semantic-search |
| Anomalies / Rejects / Data-Gaps tab navigation | ❌ | — (no tab-switch command) |
| LLM backend config | ❌ | — |
| Clear data | ❌ | — (forbidden) |

**R5 gap count: 11 tools** are not driveable by Myrm. To run the entire
onboarding and demo, Myrm needs (at minimum) a `set-bottom-tab` command, control
of daypart/trips/theme, and a sanctioned way to trigger demo-generation and walk
the user through upload — without violating the non-destructive guard for real
uploads.

## 7. Audit execution model (the workflow)

The run is a **pipeline**: for each area (left, map, bottom, myrm, cross-cutting),
an agent drives the surfaces via Chrome automation against the dev server, scores
C1–C6, and **appends** findings to [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md). A
second pass adversarially verifies each S0/S1 finding (reproduce the failing
interaction) before it is marked CONFIRMED.

- **Wave 1 — drive & observe.** One agent per area (4 area agents + 1 cross-cutting),
  each owns its IDs, each appends findings with the schema in §8 of the findings
  file. Disjoint surface ownership ⇒ parallel.
- **Wave 2 — verify.** Re-run every S0/S1 interaction; downgrade unconfirmed.
- **Wave 3 — synthesize.** Rank by severity × claim-impact; produce the
  remediation backlog at the top of the findings file.

The dev server must be running (`npm run dev`) before the workflow starts. Each
agent records the surface ID, the lens that failed, the observed behavior, and a
screenshot/console reference where relevant.

## 8. Definition of done

- Every `L-*`, `M-*`, `B-*`, `Y-*`, `Y-CAP-*`, and `X-*` ID has a recorded
  verdict in [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md).
- Every WARN/FAIL has a finding with severity and a remediation note.
- R1–R7 each have an explicit pass/fail with evidence.
- The remediation backlog is ranked and ready to dispatch.
