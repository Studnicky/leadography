# Graph Explorer — three-mode main stage + unified D-pad

> Plan for turning the center stage into a three-mode surface — **2D map · 3D globe ·
> Data Graph** — driven by one shared D-pad. Adopts the Dagonizer "Archivist" memory-graph
> idea, rebuilt on the latest cosmos (`@cosmos.gl/graph` 3.1) and our React/FSM/Tailwind stack.

## Current status

This is a historical implementation plan. The live app has the map/globe/graph stage,
Cosmos graph explorer, shared mode controls, graph palette integration, and state/cache
coverage described in [STATUS.md](./STATUS.md). Remaining graph-stage work is tracked in
[REMEDIATION.md](./REMEDIATION.md): production bundle warnings, browser acceptance,
runtime warning checks, and the UI-template remediation pass.

## 1. Goal

The main panel (`App.tsx` col 2) today renders `LeadoMap` only, with a 2D/3D toggle button
(`LeadoMap.tsx:212`). Turn it into a **three-mode stage** with a segmented control
(`2D | 3D | Graph`) and a **D-pad that drives whichever mode is active** — pan / zoom / fit /
center on the map camera in 2D and 3D, and on the cosmos graph camera in Graph mode.

## 2. What Dagonizer does — and where we do better

Dagonizer's Archivist (`docs/.vitepress/theme/components/MemoryGraph.vue`, `graph/GraphDpad.vue`)
renders an RDF quad store with cosmos:

| Dagonizer (studied) | Our version |
|---|---|
| `@cosmos.gl/graph@3.0.0`, WebGL 2D force layout | `@cosmos.gl/graph@3.1.0` (latest) |
| **Pan fakes camera by shifting *every* node** (`mgPanBy`, MemoryGraph.vue:346-366) → physics re-settles each press | **Native camera pan** via `setZoomTransformByPointPositions()` — nodes never move, no re-settle |
| Vue SFCs, vitepress-coupled | React 18 hook + FSM, matches our stack |
| Data = RDF quad store → `buildBuffers()` pure transform to `Float32Array` | Data = our worker RDF graph (pockets + coref/lineage) → same pure-buffer pattern |
| Label overlay canvas painted every tick | Same technique, but cull off-screen labels (Dagonizer paints all — its noted large-graph rough edge) |
| Hard-coded layer colors | `TierVocab` (already built) drives node color; `Legend` (already built) reused |
| D-pad = pure event emitter (portable 1:1) | Port the emitter; back it with an **abstract controller** so it also drives deck.gl |

cosmos API we rely on (confirmed in 3.x): `new Graph(container, config)`,
`setPointPositions/Colors/Sizes`, `setLinks`, `render/start/pause`, `setZoomLevel(level, dur)`,
`fitView(dur)`, `setZoomTransformByPointPositions(points, dur, scale)`, `getZoomLevel`,
`spaceToScreenPosition`, `trackPointById` / `getTrackedNodePositionsMap`, `destroy`; callbacks
`onClick / onZoom / onSimulationTick`. Confirm exact 3.1 signatures against the shipped `.d.ts`
at implementation time.

## 3. Architecture — the crux: one D-pad, three cameras

The D-pad must not know about deck.gl or cosmos. It emits **abstract camera intents**; each mode
supplies a controller that maps intents to its own camera API.

```
src/interfaces/ViewController.ts        // interface
  pan(dxPx, dyPx): void                 // screen-space delta
  zoomBy(factor): void                  // >1 in, <1 out
  fit(): void                           // frame all data
  center(): void                        // recenter on centroid
  readonly capabilities: { rotate: boolean }   // globe exposes rotate

src/app/dpad/Dpad.tsx                   // presentation only; calls the ACTIVE controller
src/app/stage/StageController.ts        // holds the active ViewController (ref/context), swapped on mode change
```

Three implementations:

| Controller | Mode | Mechanism |
|---|---|---|
| `DeckMapController` | 2D `MapView` | `WebMercatorViewport.unproject(center ± delta)` → new lng/lat; `zoom ± step`; `fitBounds(pockets)`. Applied via the existing controlled `viewState` + a short `LinearInterpolator`. |
| `DeckGlobeController` | 3D `_GlobeView` | pan = rotate: up/down → latitude (clamp ±85), left/right → longitude; `zoom ± step`; fit → centroid + zoom. |
| `CosmosController` | Graph | `setZoomTransformByPointPositions` for native pan/frame; `setZoomLevel(z*factor, dur)`; `fitView(300)`. **No node translation.** |

The map already manages `viewState` locally (`LeadoMap.tsx:82`, `onViewStateChange`). D-pad camera
moves stay **imperative and local** — they do *not* round-trip the FSM (same pattern as today's
mouse interaction). Only **mode selection** goes through the FSM.

## 4. FSM & state wiring

Minimal, honors the existing pure-reducer machine:

- **`AppState.ts:102-106`** — extend `MapMode`: `{ '2d', '3d', 'graph' }`. (Conceptually "stage mode".)
- **`AppEvent.ts:46`** — `SET_MAP_MODE` already carries `mode`; widen its type to include `'graph'`.
- **`AppMachine.ts:580-583`** — `SET_MAP_MODE` reducer already just sets `state.mapMode`; no change beyond the type.
- **`App.tsx:36-48`** — center stage renders a new `MainStage` instead of `LeadoMap` directly.

```
src/app/stage/MainStage.tsx
  mapMode === 'graph' ? <GraphExplorer/> : <LeadoMap/>     // LeadoMap keeps its own 2d/3d view swap
  renders <StageModeControl/> (segmented 2D|3D|Graph) + <Dpad/> as overlays (absolute, top-right,
  replacing the LeadoMap.tsx:212 toggle button)
```

`StageModeControl` dispatches `SET_MAP_MODE`. On mount, each view registers its `ViewController`
with `StageController`; `MainStage` swaps the active controller when `mapMode` changes.

## 5. Graph data model — visualize the reified RDF graph via the ontology

**Decision:** the graph view visualizes the **actual reified ingest-enrich graph** — records,
entities, and their typed relationships — not a pockets-only projection. Node/edge *types* and
labels come from the **json-tology ontology + schema/type joining** that the pipeline already uses
to reify. This makes the graph a faithful window into the "truth layer," typed correctly, rather
than a bespoke client-side model.

- **Nodes = pockets + records + entities.** Pockets remain (colored by `TierVocab.get(tier).rgba`,
  size `∝ √count`) as high-level anchors; drilling in materializes the reified record/entity nodes
  (from `sampleIris` and their neighbors) with their **ontology class** driving color/shape/label.
  Because record-level nodes can be numerous, this mode needs **level-of-detail / culling**
  (expand-on-demand, off-screen cull, degree/importance thresholds).
- **Edges = typed relations from the reified graph.** Use the ontology's object properties
  (`owl:sameAs` coref, `prov:wasDerivedFrom` lineage, source/temporal/geo block relations, offer/
  campaign joins) as typed, labeled edges. json-tology supplies the type/schema join so an edge
  knows what it *is*, not just that two IRIs connect.
- **Buffers:** `src/app/graph/GraphBuffers.ts` — pure `(nodes, edges) → { positions, colors, sizes,
  links, meta }` `Float32Array`s, mirroring Dagonizer's `buildBuffers`. `meta[i]` (parallel array)
  holds `{ iri | pocketId, ontologyClass, label, tier?, variant }` for click→select, ontology-typed
  color/label, and inspector rendering.
### 5a. `graph:query` — the typed-subgraph worker handler (locked from GX-R review)

Reification model (evidence from the review):
- **6 ontology entity classes** — each entity schema's `$id` is its rdf:type class:
  `urn:leadography:entity:{spend,click,lead,postback,quality,campaign}` (`LeadographyIris.ts:50-55`).
  Node class is recovered by decoding a subject's quads through `EntitySchemaByType.map`
  (`LeadographyRegistry.fromQuads`, `worker.ts:1150-1161`); `recordType` predicate
  (`spend_fact`/`click_fact`/… `LeadographyIris.ts:77`) is the fast discriminator.
- **Named graphs** (`LeadographyIris.ts:189-198`): `…:graph:data` (entity quads), `…:graph:identity`
  (`owl:sameAs` clusters), `…:graph:provenance` (`prov:wasDerivedFrom` chains), `…:inferred`,
  `…:dead-letter`, `…:tbox`.
- **Typed edges** to render:
  - `owl:sameAs` — identity cluster, symmetric+transitive, in `…:graph:identity`.
  - `prov:wasDerivedFrom` — lineage, directed, in `…:graph:provenance`.
  - **join-key edges** (IdentityBlock, `blocks.ts:202-259`): `campaignId` (spend↔postback↔campaign),
    `clickId` (click↔postback), `transactionId` (postback↔spend), `leadId` (lead↔postback),
    `offerId` (postback↔offer), platform click ids `gclid/fbclid/ttclid/msclkid` (click↔lead).

**New worker handler `graph:query`** (add to `worker.ts` dispatcher near `lineage`, protocol in
`src/app/worker/protocol.ts`, client method in `WorkerQueryClient.ts` mirroring `lineage()`):

```ts
// UI → Worker
type GraphQueryMsgType = {
  type: 'graph:query'; queryId: string;
  entityIri: string;                 // root (or a pocket's sampleIris[0])
  depth: number;                     // 0=node, 1-3 hops (cap 3)
  edgeFilter?: { predicates?: string[]; excludePredicates?: string[] };
  nodeTypeFilter?: string[];         // entity class IRIs
  limit?: number;                    // max nodes, default 500 (LOD bound)
};
// Worker → UI
type GraphSubgraphType = {
  nodes: { iri: string; class: string; recordType?: string; label: string;
           properties?: Record<string, string | number | null> }[];
  edges: { src: string; dst: string; predicate: string; predicateLabel: string }[];
  depth: number; nodesExplored: number;
};
type GraphResultMsgType = { type: 'graph:result'; queryId: string; subgraph: GraphSubgraphType };
```

Handler = BFS from `entityIri` over `owl:sameAs` + `prov:wasDerivedFrom` + join-key predicates,
decode each subject's quads → class + label, respect `depth`/`limit`. **Label strategy:** click→
`clickId`, lead→`email|phone|leadId`, postback→`transactionId`, spend→`campaignId`, else IRI suffix.
`lineage:query` stays as an identity/provenance fallback. `GraphBuffers` colors nodes by ontology
class (map the 6 classes to a palette; pockets keep `TierVocab` colors when shown as anchors) and
labels edges by `predicateLabel`.

> **Sequencing:** P2 renders **pocket** nodes (no new worker query needed) so cosmos + D-pad land
> fast. P3 adds `graph:query` for record/entity nodes + typed edges + expand-on-demand LOD.

## 6. Component/file manifest

```
src/interfaces/ViewController.ts          NEW  interface
src/app/stage/MainStage.tsx               NEW  mode switch + overlays
src/app/stage/StageModeControl.tsx        NEW  2D|3D|Graph segmented control
src/app/stage/StageController.ts          NEW  active-controller registry
src/app/dpad/Dpad.tsx                      NEW  presentation (port GraphDpad layout; a11y labels)
src/app/dpad/DeckMapController.ts          NEW  2D
src/app/dpad/DeckGlobeController.ts        NEW  3D
src/app/graph/useCosmosGraph.ts            NEW  React hook (mount/update/destroy, zoom state)
src/app/graph/CosmosController.ts          NEW  graph ViewController
src/app/graph/GraphExplorer.tsx            NEW  container + canvas + label overlay + inspector
src/app/graph/GraphBuffers.ts              NEW  pure pockets/edges → buffers
src/app/graph/GraphLabels.ts               NEW  canvas label painter (culls off-screen)
src/app/map/LeadoMap.tsx                   EDIT register DeckMap/Globe controller; drop toggle button (moves to StageModeControl)
src/app/machine/AppState.ts                EDIT MapMode += 'graph'
src/app/machine/AppEvent.ts                EDIT SET_MAP_MODE mode type += 'graph'
src/app/App.tsx                            EDIT center stage → <MainStage/>
src/app/vocab/{TierVocab,Legend}           REUSE node colors + graph legend
```

## 7. Myrm capabilities (extends the existing set)

- `set-stage-mode` (`2d | 3d | graph`) — thin wrapper over `SET_MAP_MODE`.
- `pan-view` / `zoom-view` / `fit-view` — call the active `ViewController` (works in all three modes).
- `focus-node <pocketId>` in graph mode — `trackPointById` + `setZoomTransformByPointPositions`.

## 8. Phasing (sprout-then-swap, reviewed at each boundary)

1. **P1 — D-pad on the map (no graph yet).** Build `ViewController` + `Dpad` + `DeckMapController` +
   `DeckGlobeController` + `StageController`; `MainStage` wraps the existing `LeadoMap`; segmented
   control replaces the toggle button. Ships a working D-pad on 2D/3D immediately. *Swap step:*
   retire `LeadoMap.tsx:212` toggle.
2. **P2 — cosmos graph mode.** Add `@cosmos.gl/graph@3.1`; `useCosmosGraph`, `GraphBuffers`
   (pockets→nodes), `GraphExplorer`, `CosmosController`. Graph mode renders pockets; D-pad drives it.
3. **P3 — edges + interaction.** Lazy lineage/coref expansion on click; node→`SELECT_POCKET`→drilldown
   reuse; inspector panel; label overlay with culling.
4. **P4 — Myrm + polish.** Capabilities above; graph `Legend`; D-pad a11y labels; large-graph LOD.

## 9. Open decisions & risks

- **Node granularity:** pockets-only (recommended MVP) vs pockets + record/entity nodes from
  `sampleIris` (richer, but can grow large → needs LOD/culling). Start pockets-only.
- **Edge sourcing:** lazy per-node lineage (recommended MVP) vs a new worker `graph:query` for the
  full coref/lineage subgraph (deferred).
- **deck.gl version drift:** `package.json` pins `@deck.gl/* ^9.2.11` **and** `deck.gl ^9.3.5` — align
  to 9.3.5 before P1 to avoid mixed-version runtime surprises.
- **cosmos native pan:** confirm `setZoomTransformByPointPositions` semantics against the 3.1 `.d.ts`;
  the node-shift fallback exists but is the very thing we're improving away from.
- **Physics vs. readability:** cosmos force layout wanders; capture a zoom floor after first `fitView`
  (Dagonizer's timing trick) and consider a "freeze layout" toggle for a stable demo.
</content>
</invoke>
