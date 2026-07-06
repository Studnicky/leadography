# Leadography - Profit Intelligence Strategy

## Position

Leadography is not primarily a dashboard, attribution model, or AI chat layer. It is a
profit-leak intelligence engine for media buyers.

The product promise is direct:

> Leadography finds where paid traffic is leaking money, where profitable scale is
> hidden, why the signal is trustworthy, and what action should make or save money next.

The advanced substrate matters only when it produces money actions:

- **Streaming DAG ingest** turns messy files into canonical rows while the operator is
  still watching, so obvious waste can surface before every enrichment finishes.
- **RDF provenance** keeps row, file, source-system, entity, and join evidence attached
  to every recommendation.
- **Graph joins** reveal cross-upload relationships that dashboards flatten away:
  campaign -> click -> lead -> postback -> CRM status -> ESP outcome -> revenue.
- **Vector similarity** finds underfunded pockets that resemble proven winners and
  finds suspicious pockets that resemble known poison.
- **Drilldown** owns filtering, grouping, sorting, date scope, graph scope, map scope,
  chart scope, exports, and Myrm commands, so every action is taken against the same
  report state.
- **Myrm** is not the insight source. Myrm is the operator guide over deterministic
  evidence and profit-ranked actions.

## Additive Product Rule

The profit-intelligence roadmap is additive. Existing capabilities remain product
features and must keep working:

- ingest pipelines
- staged enrichment
- map exploration
- drilldown filtering, grouping, date scoping, and readouts
- RDF provenance
- graph traversal
- vector search
- anomalies
- data gaps
- experiments/enrichment emissions
- exports
- Myrm onboarding, narration, and command routing

New money features should reuse those surfaces instead of replacing them. The product
adds profit-ranked enrichments, action classification, evidence packets, and Myrm
playbooks on top of the current data model. Tier labels, graph evidence, vector
similarity, data gaps, experiments, and map/drilldown views become inputs to the
profit-action layer; they do not disappear.

Implementation rule: do not delete or collapse an existing analytical surface just
because a profit-oriented readout is added. Prefer adding a derived field, projection,
tab section, export column, Myrm route, or enrichment emission that composes with the
current pipeline.

## Verified Implementation Status

Verified against the indexed codebase and current worktree on July 6, 2026.

| Area | Status | Verified implementation |
| --- | --- | --- |
| Profit Leak Ledger | Implemented | `src/app/panels/PocketsPanel.tsx` computes scoped ledger totals, per-action impact rows, and ledger export rows. |
| Profit action contract | Implemented | `src/app/ops/ProfitActions.ts` provides the shared action fallback and expected-impact contract used by Pockets, Myrm, exports, alerts, and server manifests. |
| Evidence packets | Implemented | `src/app/ops/ProfitActionPacketBuilder.ts`, `src/app/ops/DataRequestPacketBuilder.ts`, and `src/app/panels/ExperimentsPanel.tsx` build cut, scale, makegood, data-request, and experiment packets with drilldown scope, graph paths, row evidence, and workflow context. |
| Data-gap expected value | Implemented | `src/app/panels/DataGapPanel.tsx`, `src/app/panels/BottomDrawerExportRows.ts`, and `src/app/myrm/MyrmIntentRouter.ts` expose scoped data-gap ranking, packet export, and Myrm playbook routing. |
| Myrm profit playbooks | Implemented | `src/app/myrm/MyrmIntentRouter.ts` and `src/app/myrm/MyrmCapabilityExecutor.ts` use capability classification to open cut, scale, test, investigate, negotiate, truth-gap, contamination, and budget-queue workflows against the active drilldown scope. |
| Graph/vector profit discovery | Implemented | `src/orchestration/worker.ts` builds contamination, scale-lookalike, and poison-lookalike peers and indexes pocket semantic documents as `pocket:<pocketId>` entries. |
| Drilldown-owned date scope | Implemented | `src/app/drilldown/DrilldownScope.ts` and `src/app/drilldown/useDrilldownWindowedCells.ts` drive the worker-backed date window consumed by the map, graph, pockets, Myrm, and bottom-drawer exports. |
| Auto enrichment and replay | Implemented | `src/orchestration/worker.ts` reposts auto experiments on load/finalize, and `src/app/panels/TimelinePanel.tsx` exposes replay immediately from the live timeline state. |
| Durable report-state restore | Implemented | `src/orchestration/persistence/WorkerPersistence.ts` and `src/orchestration/worker.ts` persist fold, graph, vectors, keyword index, bounded sample records, and loaded date window, then hydrate and re-emit report enrichments. |
| Workflow and ops handoff | Implemented | `src/app/panels/PocketsPanel.tsx`, `src/app/panels/TuningPanel.tsx`, `src/app/ops/BudgetActivationManifestBuilder.ts`, and `src/app/ops/ServerJobManifestBuilder.ts` provide local workflow controls, audit history, budget activation manifests, queued activations, local execution history, and server-job manifest export. |
| Browser-side alerts | Implemented | `src/app/machine/AppMachine.ts` and `src/app/panels/ToastHost.tsx` emit profit-action toasts and route clicks back into the matching pocket evidence state. |
| Connector refresh and scheduled ingest | Partial | The browser can schedule recurring sample-generator ingest and export scheduled-ingest job manifests, but the app does not yet ship broad external live connectors or a server executor in this repo. |
| Budget push beyond handoff | Partial | The browser validates, queues, and locally executes approved budget activation manifests with workflow/audit advancement, but direct third-party budget push still remains a future connector/server capability. |

### Current Read

- **P0 is implemented in the current app.** The ledger, shared action contract,
  scoped exports, data-gap packets, and Myrm action/data-gap playbooks are in the
  product now.
- **P1 is implemented in the current app.** Profit discovery, semantic pocket
  indexing, deterministic graph paths, scoped truth-gap and contamination routing,
  and snapshot-aware restore behavior are in place.
- **P2 is partially implemented.** The browser-side workflow, alerts, holdout power
  planning, activation manifests, and server-job manifests exist. Full live connector
  coverage and remote execution remain handoff surfaces rather than complete in-app
  delivery.

## Competitor Feature Comparison

Market references checked on July 5, 2026:

- Rockerbox: unified attribution, MMM, and incrementality measurement.
- Northbeam: MTA, MMM, and automated incrementality/lift testing.
- Triple Whale: ecommerce operating platform with unified measurement, MMM,
  incrementality, MTA, and AI operator workflows.
- HYROS: ad tracking, true-source attribution, AI optimization feedback, customer
  journey reporting, and LTV/subscription attribution.
- Supermetrics, Funnel, Improvado, Adverity: marketing data extraction, connectors,
  transformations, governed data foundations, AI query layers, dashboards, and
  activation.
- RedTrack, Voluum, CAKE: click tracking, postback tracking, affiliate attribution,
  routing, and campaign operations.
- CARTO, Tableau Maps, Kepler.gl: mature spatial visualization and geospatial analysis.

| Feature / capability | Measurement suites | Data hubs | Affiliate trackers | Geospatial BI | Leadography target |
| --- | --- | --- | --- | --- | --- |
| Multi-touch attribution | Strong | Usually downstream / BI-driven | Partial | Not native | Not the wedge |
| MMM / incrementality | Strong in Rockerbox, Northbeam, Triple Whale | Some partners/models | Weak | Not native | Future calibration layer |
| Connector coverage | Strong | Very strong | Strong in performance channels | Data-source dependent | Future productization |
| Live click/postback tracking | Medium | Weak | Strong | Weak | Future connector/server layer |
| Generic dashboards/reporting | Strong | Strong | Medium | Strong | Secondary |
| AI chat over marketing data | Growing | Strong | Emerging | Weak | Narrow, evidence-bound Myrm |
| Geo visualization | Usually basic | BI-dependent | Usually basic | Strong | Core operator surface |
| Local-time traffic pockets | Usually weak | Possible but custom | Weak | Possible but custom | Core primitive |
| Cross-upload row lineage | Hidden or warehouse-dependent | Governed but generic | Source-specific | Generic | First-class RDF evidence |
| Graph relationship traversal | Usually hidden | Sometimes knowledge-graph backed | Weak | Not marketing-native | Core insight substrate |
| Vector similarity over pockets/entities | Usually not exposed | AI layer may infer | Weak | Not marketing-native | Core profit finder |
| Profit-ranked cut/scale/test queue | Often summary-level | Usually custom | Campaign-level | Not native | Core product |
| Data-gap expected value | Weak | Data quality, not profit-value | Weak | Not native | Core product |
| Publisher/source makegood evidence packet | Weak | Custom report | Partial | Not native | Core product |

The opportunity is not to outbuild every incumbent feature. The opportunity is to use
the advanced data model to answer the money questions they do not answer at the level a
buyer can act on tomorrow morning.

## Profit-Driving Features They Usually Do Not Support

### 1. Profit Leak Ledger

Default view: rank every pocket by expected dollar impact.

Pocket = geo x local hour/daypart x source x campaign x device x landing page x offer.

For each pocket:

- spend
- revenue
- payout
- approved/rejected postbacks
- valid/duplicate/junk CRM outcomes
- unsubscribe/complaint drag
- platform-reported conversions
- real downstream conversions
- confidence
- action: cut, scale, test, investigate, negotiate
- expected monthly money impact

Example output:

| Action | Segment | Why | Expected impact |
| --- | --- | --- | --- |
| Cut | Taboola / mobile / AZ / 01-04 local / Page B | Cheap CPL, 68% rejected postbacks, elevated unsubscribes | Save $18,400/mo |
| Scale | Google / desktop / Germany / 18-22 local / Offer A | High CPL upstream, strong approval and margin downstream | Add $9,700/mo margin |
| Investigate | Meta / campaign C / UK / mobile | $41k spend but no CRM quality surface uploaded | Resolve $41k uncertain spend |
| Negotiate | Publisher subid X | Shared source poisons 14 pockets across 3 campaigns | Makegood / blocklist evidence |

This should add a profit-first action queue while retaining tier as a badge, filter,
grouping, and analytical dimension. Tier explains quality; money impact prioritizes
operator action.

### 2. Postback Truth Delta Graph

Use RDF + graph joins to compare platform-reported performance against downstream
truth.

For any campaign/source/pocket:

```
platform conversions
  -> joined click records
  -> joined lead records
  -> approved postbacks
  -> rejected postbacks
  -> CRM valid / duplicate / junk
  -> ESP unsubscribe / complaint
  -> revenue / payout / margin
```

The UI should answer:

- Which platform-reported conversions survive downstream?
- Which campaigns report conversions that never become approved leads?
- Which publishers create the largest downstream truth gap?
- Which segments look expensive upstream but monetize downstream?
- Which rows prove the discrepancy?

This is how Leadography makes money: it stops spend from following platform fiction.

### 3. Similarity-Based Scale Finder

Use vectors over canonical records, pockets, campaigns, pages, offers, and source
metadata.

Inputs:

- known scale pockets
- known poison pockets
- pocket metric vectors
- textual metadata: campaign name, creative angle, page, offer, source labels
- graph context: shared join keys, publishers, campaigns, offers

Outputs:

- underfunded pockets that resemble winners
- high-spend pockets that resemble known poison
- creative/page/source combinations that explain a winning cluster
- recommended scale candidates ranked by confidence and expected margin

Example:

> Phoenix mobile evening traffic on Offer A is profitable. Similar underfunded pockets
> exist in Tucson, Las Vegas, and Albuquerque with the same offer/page/source pattern and
> acceptable postback quality. Expected upside: $12,600/mo.

Semantic search is not the feature. Profit-neighbor discovery is the feature.

### 4. Contamination Radius

Use graph traversal to identify a bad source's blast radius.

Starting from one poison pocket, traverse:

- publisher/subid
- campaign
- ad set
- page
- offer
- affiliate/network
- click IDs / transaction IDs
- local-time burst patterns
- shared rejection signatures

Output:

- all adjacent pockets likely contaminated by the same root cause
- the minimum blocklist/cut action that removes the poison
- pockets that look bad only because they are adjacent to contaminated traffic
- pockets that remain safe after isolating the contaminant

This should produce an operator action:

> Block publisher subid X across campaigns A, B, and D between 00-04 local in AZ/NV.
> Keep campaign B desktop evening traffic active; it does not share the rejection
> signature.

### 5. Data Gap Expected Value

Missing data is not a warning; it is a ranked money opportunity.

For each missing data surface:

- which pockets are blocked from cut/scale decisions?
- how much spend is trapped in uncertainty?
- which upload/connector resolves the most money?
- what decision becomes possible after the data arrives?

Example:

| Missing surface | Blocks | Current spend at risk | Decision unlocked |
| --- | --- | --- | --- |
| CRM lead status | 82 pockets | $47,200 | cut duplicate-heavy sources vs scale valid leads |
| Affiliate postbacks | 31 pockets | $28,900 | confirm real approval/rejection |
| ESP unsubscribe data | 19 pockets | $13,400 | prevent list-quality poison |

The product should tell the buyer: "Upload this next because it resolves the most money."

### 6. Budget Movement Queue

Leadography should end every ingest with a queue of profit actions:

- **Cut**: stop or reduce spend where downstream evidence is bad.
- **Scale**: increase spend where downstream value is strong and stable.
- **Test**: use holdout or geo-test enrichment where confidence is not high enough to cut/scale.
- **Investigate**: collect missing data, inspect suspicious joins, or confirm mapping.
- **Negotiate**: send publisher/network evidence for makegoods, refunds, or source
  exclusions.

Each action needs:

- expected dollar impact
- confidence
- risk
- evidence packet
- affected platforms/campaigns/sources
- exact drilldown state
- exportable row/provenance support

### 7. Evidence Packets

Exportable artifacts make the tool operational, not just analytical.

Packet types:

- **Cut packet**: evidence for turning off a campaign/source/pocket.
- **Scale packet**: evidence for adding budget.
- **Publisher makegood packet**: rejected/duplicate/unsubscribed evidence tied to source
  rows and postbacks.
- **Data request packet**: missing data surface and expected value of resolving it.
- **Experiment packet**: holdout/geo-test proposal with expected information gain.

Every packet should include:

- summary recommendation
- expected impact
- deterministic metric table
- join graph path
- source files and row IDs
- drilldown scope/config
- confidence and missing signals

## Profit Feature Roadmap

### P0 - Make Money Visible

These features convert the current app from insight surface to money surface:

1. Profit Leak Ledger
2. money-ranked pocket sorting
3. cut / scale / test / investigate / negotiate action queue
4. data-gap expected value
5. evidence packets

Implementation notes:

- Extend worker projections to compute `expectedImpact` per pocket from spend,
  revenue, payout, rejection drag, duplicate drag, unsubscribe drag, and confidence.
- Add action classification on top of current tier/signals.
- Profit action derivation uses one shared browser-side contract across Pockets, Myrm,
  Myrm narration, browser alerts, Tuning ops summaries, budget activation manifests,
  and server job manifests. When restored or partial snapshots lack enriched
  `profitAction` fields, the contract falls back from tier to
  cut/scale/test/investigate semantics so UI counts, Myrm playbooks, exports, alerts,
  and handoffs stay aligned.
- Add an export path that serializes drilldown scope, graph lineage, and row evidence.
- Make Myrm's default "what should I do?" route open the action queue, not chat-only
  narration.
- Pockets includes a Profit Leak Ledger summary for the current drilldown scope:
  total expected impact, spend basis, save/gain/recover/resolve totals, per-action
  impact rows, and a ledger export.
- Data Gaps exports include a `dataRequestPacket` with the missing signal, requested
  data surface, expected value, spend at risk, decision unlocked, scoped drilldown
  state, groupBy, config, and pocket context.
- Data request packets are built through one shared ops builder for both the bottom
  drawer export and the Data Gaps panel export. The packet preserves the existing
  missing-signal fields and also carries summary recommendation, metric table,
  campaign IDs, graph paths, sample IRIs, source rows, confidence, recommendation
  context, drilldown scope/config, and groupBy for operational data-collection
  handoff.
- Data Gaps also aggregates the current scoped rows by missing surface and shows the
  highest-value upload/connect-next recommendation. Selecting a surface reuses the
  shared drilldown projection path, so the chart, pocket rows, and export packet stay
  scoped to the same missing-signal decision.
- Myrm has a classifier-selected Data Gaps playbook. When the vector intent selects
  missing-data/upload-next guidance, Myrm opens Data Gaps, selects the highest
  expected-value blocked pocket, and explains the signal, spend at risk, and decision
  unlocked from the current data-gap enrichment state.
- Pockets exports include explicit cut and scale packet files in addition to the
  generic pocket evidence export, budget-change export, ledger export, and makegood
  export. Cut and scale packets carry the recommendation, expected impact, metric
  table, graph paths, row IRIs, source file/row locators, missing signals, workflow
  state, and exact drilldown scope/config used for the decision.
- Cut, scale, and publisher makegood packet JSON is built by a shared ops packet
  builder instead of by the Pockets panel. The builder keeps the current export row
  fields and adds packet type, graph path list, serialized graph paths, missing-signal
  names, metric table, affected segment/source dispute context, row evidence, workflow
  state, and audit history from the same contract for every operational packet.
- Generic pocket evidence exports use the shared profit-action derivation, so
  restored snapshots still export action, confidence, expected impact, impact kind,
  rationale, risk, graph paths, sample IRIs, source rows, workflow state, and audit
  context even before a fresh enrichment pass rewrites the pocket action field.

### P1 - Use Graphs and Vectors to Find Money Competitors Miss

1. Similarity-Based Scale Finder
2. Contamination Radius
3. source/publisher makegood packet
4. graph-path explanation for every recommendation
5. Myrm "make me money" playbook

Implementation notes:

- Embed pocket summaries and canonical record/entity descriptions.
- Build nearest-neighbor queries for scale-like and poison-like pockets.
- Add graph traversal presets for shared source, offer, page, campaign, and join-key
  relationships.
- Rank recommendations by expected margin, confidence, and blast radius.
- Pockets show truth-gap, rejection, duplicate, suppression, approval, margin, and
  spend evidence inline with each profit action. Contamination radius, scale
  lookalikes, and poison lookalikes remain attached as graph/vector discovery and flow
  into exports. The row surface shows peer pocket IDs, confidence scores, shared
  dimensions, and graph paths for those discoveries.
- Worker-side graph/vector discovery, semantic pocket documents, and holdout
  enrichment use the same shared profit-action derivation as the UI, so restored or
  partial snapshots still produce action-aware scale, poison, test, and investigate
  queues before a fresh enrichment pass rewrites the pocket action field.
- Durable worker snapshots include the bounded canonical sample record ring in
  addition to fold metrics, graph, vector, keyword indexes, and the loaded date
  window. Hydration rebuilds the sample runtime indexes from those records and posts
  the restored load-complete date range before reposting aggregate, data-gap, anomaly,
  insight, and experiment enrichment, so restored sessions repopulate date controls,
  creative/landing enrichment, and semantic-hit navigation instead of returning data
  without its report state.
- Evidence queries carry a typed postback-truth chain: platform-reported conversions,
  joined clicks, leads, postbacks, approved/rejected outcomes, CRM validity and
  duplicates, ESP suppression, spend, revenue, payout, margin, truth gap, and bounded
  sample IRIs plus source file/row locators proving the recommendation. Evidence
  payloads also include campaign IDs, profit action, profit metrics, and graph/vector
  discovery so the Evidence panel can show the same graph paths used by exports and
  activation handoffs. Myrm's evidence capability reads the same payload fields, so
  evidence-bound answers include the profit action, money metrics, campaigns, and graph
  path context instead of only tier and score.
- Myrm has classifier-selected profit playbooks for cut, scale, test, investigate,
  and negotiate requests. The registry-derived vector intent classifier selects
  the playbook capability, then Myrm deterministically ranks the matching
  action queue by expected impact, opens the highest-impact pocket, summarizes the
  top candidates, and points the operator to the correct evidence/export handoff.
- The test playbook opens the existing holdout experiment handoff, preselects the
  highest-impact test pocket, and runs the holdout analysis so the geo-test power plan
  is visible immediately.
- Myrm's deterministic playbook rankings use the active drilldown scope. Profit action
  queues, top/worst pocket answers, truth-gap ranking, contamination ranking, data-gap
  guidance, approved-action review, and list-pockets responses operate on the same
  scoped pocket set as the visible Pockets/Data Gaps/Enrichments panels.
- Myrm routes truth-gap, postback-truth, contamination-radius, blast-radius, and poison
  lookalike questions to the Pockets evidence state, selecting the highest-impact
  pocket instead of answering with generic narration.
- Makegood packet export exists for cut and negotiate recommendations. It carries
  source, pocket, expected impact, quality drag metrics, sample IRIs, and graph-path
  evidence for publisher or network follow-up. Each exported row also includes a
  structured `makegoodPacket` with summary recommendation, deterministic metric table,
  drilldown scope/config, missing signals, workflow audit, campaign IDs, source rows,
  and graph paths.
- Pocket-level semantic documents are indexed into the existing vector and keyword
  substrate as `pocket:<pocketId>` entries after embed/finalize, retune/recalc, and
  hydrate. Semantic search results can now resolve those pocket hits back to map
  coordinates and pocket IDs, so profit-neighbor discovery and Myrm search operate on
  both canonical record/entity text and profit-ranked pocket summaries.
- Pocket projections carry bounded campaign IDs from the campaign association graph.
  Graph/vector discovery uses relationship tokens for source, offer, page, device,
  daypart, country, and campaign, so contamination, scale, and poison peer paths can
  explain shared campaigns instead of flattening them away. Campaign evidence also
  flows into semantic pocket documents, the graph explorer's source/offer/page/campaign
  entity hubs, pocket exports, cut/scale/makegood packets, and budget activation
  manifests.
- Every pocket recommendation has a deterministic graph path built from its own source,
  geo, device, daypart, page, offer, and campaign evidence. Discovery peers add
  contamination, scale-lookalike, and poison-lookalike paths on top of that baseline,
  so evidence views, packet exports, experiment packets, and budget activation manifests
  never depend on vector-neighbor availability to explain why a recommendation exists.
- The drilldown-owned date range constrains map and graph pocket sets through the
  worker's windowed geohash-cell query. Windowed cells are matched against pocket
  `h3Cell` values, so the map and graph no longer compare geohash density cells to
  full pocket IDs.
- Onboarding and ingest locks apply to data-entry and mutation-heavy controls, not to
  the map, map controls, layout resize handles, rail collapse controls, or bottom
  readout navigation. The operator can keep exploring and resizing the workspace while
  Myrm explains setup or the pipeline enriches data.
- Pockets and Myrm consume the same drilldown windowed-cell scope. Profit ledger rows,
  action counts, exports, Myrm profit narration, and Myrm agent runs operate on the
  date-scoped pocket set when a drilldown date range is active.
- Bottom-drawer exports for pockets, data gaps, anomalies, experiments, rejects, and
  tuning server manifests apply the active drilldown scope before serializing rows, so
  exported handoffs do not silently widen beyond the visible operator state.
- Bottom-drawer export generation receives the same worker-backed drilldown date-window
  cell set as the visible panels. Pockets, Data Gaps, Anomalies, Experiments, Rejects,
  Tuning, and resolvable Insights/Search rows serialize only rows inside the active
  drilldown-owned date scope.

### P2 - Close the Loop

1. live connectors
2. scheduled ingest
3. alerting
4. budget-change export/push
5. holdout planner and geo-test power analysis
6. team workflow: assignment, annotations, approval, audit log

Implementation notes:

- Browser-side connector refresh exists for the sample generator. It schedules repeat
  pulls through the same generated-export ingest path used by one-click sample data,
  so refreshes exercise the same DAG, RDF, graph, vector, drilldown, and enrichment
  pipeline as manual uploads.
- Browser-side alerting exists for high-impact profit actions. New cut, negotiate, and
  scale recommendations over the alert threshold emit batched navigable toasts that
  open the matching Pockets evidence state.
- Holdout suggestions include geo-test power analysis: minimum detectable effect,
  recommended sample size, sample shortfall, estimated power, readiness band, and
  design guidance. The Experiments surface renders and exports those fields with the
  existing holdout, creative, and landing-page analyses.
- Holdout exports include an `experimentPacket` that serializes the recommendation,
  drilldown state, drilldown config, groupBy, sample IRIs, profit action, money
  metrics, campaign IDs, graph paths, source-row evidence, and graph/vector discovery
  for operational test handoff.
- Experiment packets include explicit packet type, expected impact, deterministic
  metric table, and the same shared profit-action fallback used by Pockets and Myrm,
  so geo-test handoffs retain recommendation context on restored or partial snapshots.
- Pockets includes local team workflow controls for queued, approved, done, and
  rejected recommendations. Owner and decision notes stay attached to the pocket,
  each workflow change appends to an audit log, row UI shows the latest audit trail,
  and budget/cut/scale exports serialize the workflow plus audit history for
  operational handoff.
- Approved and done budget actions also export a budget activation manifest. Each row
  carries a typed, schema-validated dry-run `leadography.budget-activation.v1`
  request with idempotency key, target pocket, recommended budget delta, guardrails,
  source-row evidence, drilldown state, workflow state, and audit history so a
  connector or server job can push the change without re-deriving the recommendation.
- Approved cut/scale actions can be queued locally from Pockets after workflow approval.
  The queue validates the same budget activation manifest, deduplicates by
  idempotency key, preserves the active drilldown scope, and becomes the browser-side
  activation handoff for a connector or server runner. Ops Handoff renders the queued
  rows with pocket, action, recommended budget delta, expected impact, and readiness so
  the operator can review the handoff before exporting the server manifest. The same
  panel can execute the approved queue locally, advance workflow state to done, and
  retain newest-first activation run history for audit.
- Myrm can route approved-budget-action requests through the classifier-selected
  `queue-budget-activations` capability, validate each approved cut/scale manifest,
  queue the activations, and point the operator to the Ops Handoff state.
- Tuning exports include a `leadography.server-job-manifest.v2` handoff that describes
  scheduled ingest, durable graph/vector snapshot, and profit-ledger refresh jobs from
  the current connector schedule, connector runtime status, retention cap, vector
  collection, drilldown state, loaded data counts, profit-action counts, top ranked
  action evidence, queued budget activations, and recent local activation execution
  history. Top actions carry pocket IDs,
  expected impact, campaign IDs, rationale, risk, score, tier, and graph paths so a
  server or connector runner can execute the handoff without re-deriving the ranked
  recommendation context. The scheduled-ingest job also carries last run, run count,
  last message, and browser connector status so operators can audit freshness before a
  server runner takes over. Profit-action counts and top rows use the same shared
  action derivation as the Pockets ledger and Myrm playbooks, so server handoffs stay
  populated even when a restored snapshot needs enrichment refresh. The handoff uses
  typed job variants and is schema-validated before export.
- The durable snapshot job advertises every report-state artifact needed by a server
  runner: fold metrics, graph N-Quads, vector snapshot, keyword index, bounded sample
  records, loaded date window, and snapshot metadata.
- Ops Handoff ledger totals, action counts, pocket counts, and server-manifest top
  actions derive from the active drilldown pocket set. The live Tuning panel also
  applies the drilldown-owned date-window geohash-cell scope before rendering those
  handoff totals.
- Use connectors to keep the ledger fresh.
- Use server-backed jobs for high-volume ingest and graph/vector persistence.
- Keep the browser UI as the investigation and command surface.

## Product Messaging

Weak message:

> Leadography combines attribution, geo, drilldown, and AI.

Stronger message:

> Attribution tools tell you what got credit. Leadography tells you where profit is
> leaking, why it is leaking, what to cut or scale, and shows the row-level evidence
> trail.

Money message:

> Leadography turns fragmented ad, postback, CRM, and ESP exports into a ranked queue
> of profit actions: cut waste, scale hidden winners, run the right tests, collect the
> missing data that unlocks the most spend, and prove every recommendation with graph
> lineage.

## Decision

The next product work should not add another dashboard surface. It should make the
advanced substrate visible as money:

- DAG -> faster staged insight emission
- RDF -> defensible evidence packets
- graph -> truth-gap and contamination traversal
- vectors -> similarity-based scale and poison discovery
- drilldown -> one scoped action state
- Myrm -> guided execution of profit actions

Leadography wins by producing operator actions with expected dollar impact, not by
looking like a prettier attribution dashboard.
