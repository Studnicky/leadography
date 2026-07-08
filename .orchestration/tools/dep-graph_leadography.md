# Dependency Graph: leadography
> Import relationships, reverse dependencies, and cycle analysis
> Generated: 2026-07-08T00:43:43.327Z | SHA: 72ae577c | Source: src
---

## Cycles
### Runtime Cycles (0)
(none)

### Type-Only Cycles (3)
- src/app/machine/AppEvent.ts -> src/app/machine/AppStateType.ts
- src/app/theme/iridis/core/src/types/Engine.ts -> src/app/theme/iridis/core/src/types/Plugin.ts -> src/app/theme/iridis/core/src/types/Pipeline.ts
- src/app/theme/iridis/core/src/types/Pipeline.ts -> src/app/theme/iridis/core/src/types/Registry.ts

---

## src/adapters/AdapterRegistry.ts
- **imports:** src/adapters/cake/adapter.ts, src/adapters/everflow/adapter.ts, src/adapters/google/google.ts, src/adapters/highlevel/highlevel.ts, src/adapters/hubspot/hubspot.ts, src/adapters/klaviyo/klaviyo.ts, src/adapters/mailchimp/mailchimp.ts, src/adapters/meta/meta.ts, src/adapters/redtrack/adapter.ts, src/adapters/taboola/taboola.ts, src/adapters/tiktok/tiktok.ts, src/adapters/tune/adapter.ts, src/adapters/types/AdapterModule.ts
- **imported-by:** src/orchestration/ServiceContainer.ts, src/orchestration/Services.ts
- **external:** (none)

## src/adapters/CanonicalFieldParser.ts
- **imports:** src/time/CanonicalDate.ts
- **imported-by:** src/adapters/cake/adapter.ts, src/adapters/everflow/adapter.ts, src/adapters/google/google.ts, src/adapters/highlevel/highlevel.ts, src/adapters/hubspot/hubspot.ts, src/adapters/klaviyo/klaviyo.ts, src/adapters/mailchimp/mailchimp.ts, src/adapters/meta/meta.ts, src/adapters/redtrack/adapter.ts, src/adapters/taboola/taboola.ts, src/adapters/tiktok/tiktok.ts, src/adapters/tune/adapter.ts, src/nodes/normalize/DecodeEdgeGuardNode.ts
- **external:** (none)

## src/adapters/cake/adapter.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/everflow/adapter.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/google/google.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/highlevel/highlevel.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/hubspot/hubspot.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/klaviyo/klaviyo.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/mailchimp/mailchimp.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/meta/meta.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/redtrack/adapter.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/taboola/taboola.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/tiktok/tiktok.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/tune/adapter.ts
- **imports:** src/adapters/CanonicalFieldParser.ts, src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/types/AdapterModule.ts
- **imports:** src/adapters/types/DecodeOutcome.ts
- **imported-by:** src/adapters/AdapterRegistry.ts, src/adapters/cake/adapter.ts, src/adapters/everflow/adapter.ts, src/adapters/google/google.ts, src/adapters/highlevel/highlevel.ts, src/adapters/hubspot/hubspot.ts, src/adapters/klaviyo/klaviyo.ts, src/adapters/mailchimp/mailchimp.ts, src/adapters/meta/meta.ts, src/adapters/redtrack/adapter.ts, src/adapters/taboola/taboola.ts, src/adapters/tiktok/tiktok.ts, src/adapters/tune/adapter.ts, src/dags/services/DagServices.ts, src/orchestration/InducedAdapter.ts
- **external:** (none)

## src/adapters/types/DecodeOutcome.ts
- **imports:** (none)
- **imported-by:** src/adapters/types/AdapterModule.ts, src/dags/state/RowState.ts, src/nodes/normalize/NormalizeFlowState.ts
- **external:** (none)

## src/alerts/Anomaly.ts
- **imports:** src/schemas/FromSchema.ts
- **imported-by:** src/alerts/AnomalyDetector.ts, src/app/machine/AppEvent.ts, src/app/machine/AppStateType.ts, src/app/myrm/AnomalyList.ts, src/app/myrm/MyrmAgent.ts, src/app/myrm/MyrmState.ts, src/app/panels/AnomalyChart.tsx, src/app/panels/AnomalyChartData.ts, src/app/panels/AnomalyPanel.tsx, src/app/panels/BottomDrawerExportRows.ts, src/app/vocab/SeverityVocab.ts, src/app/worker/protocol.ts
- **external:** ajv

## src/alerts/AnomalyDetector.ts
- **imports:** src/alerts/Anomaly.ts, src/dags/state/GeoSegmentMetrics.ts
- **imported-by:** src/orchestration/worker.ts
- **external:** (none)

## src/alerts/index.ts
- **imports:** (none)
- **imported-by:** (none)
- **external:** (none)

## src/app/App.tsx
- **imports:** src/app/machine/StagePhaseGate.ts, src/app/map/MapBottomBar.tsx, src/app/panels/BottomTabBar.tsx, src/app/panels/LeftPanel.tsx, src/app/panels/MyrmPanel.tsx, src/app/panels/ToastHost.tsx, src/app/react/MachineProvider.tsx, src/app/react/shallowEqual.ts, src/app/react/useAppSelector.ts, src/app/stage/MainStage.tsx, src/app/ui/button.tsx
- **imported-by:** src/app/main.tsx
- **external:** lucide-react, react

## src/app/dpad/DeckGlobeController.ts
- **imports:** src/app/dpad/GlobePanGeometry.ts, src/app/dpad/MajorityFit.ts, src/interfaces/MapViewportGeometry.ts, src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/map/LeadoMap.tsx
- **external:** @deck.gl/core

## src/app/dpad/DeckMapController.ts
- **imports:** src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/map/LeadoMap.tsx
- **external:** @deck.gl/core

## src/app/dpad/Dpad.tsx
- **imports:** src/app/dpad/DpadButtonChrome.ts, src/app/stage/useStageController.ts, src/app/ui/Tooltip.tsx, src/app/ui/TooltipContent.tsx, src/app/ui/TooltipTrigger.tsx, src/app/ui/button.tsx, src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/graph/GraphExplorer.tsx, src/app/map/LeadoMap.tsx
- **external:** react

## src/app/dpad/DpadButtonChrome.ts
- **imports:** (none)
- **imported-by:** src/app/dpad/Dpad.tsx, src/app/graph/GraphLegend.tsx, src/app/map/MapLegend.tsx
- **external:** react

## src/app/dpad/GlobePanGeometry.ts
- **imports:** src/interfaces/MapViewportGeometry.ts
- **imported-by:** src/app/dpad/DeckGlobeController.ts
- **external:** (none)

## src/app/dpad/MajorityFit.ts
- **imports:** (none)
- **imported-by:** src/app/dpad/DeckGlobeController.ts
- **external:** (none)

## src/app/drilldown/DrilldownDateWindow.ts
- **imports:** src/drilldown/schema/DrillDownConfig.ts, src/interfaces/CanonicalDateField.ts
… [truncated: showing ~1985 of 65339 estimated tokens; raise --max-tokens to see more]