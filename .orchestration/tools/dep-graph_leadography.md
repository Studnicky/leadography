# Dependency Graph: leadography
> Import relationships, reverse dependencies, and cycle analysis
> Generated: 2026-07-05T03:05:20.915Z | SHA: 525e35c | Source: src
---

## Cycles
### Runtime Cycles (0)
(none)

### Type-Only Cycles (2)
- src/app/theme/iridis/core/src/types/Engine.ts -> src/app/theme/iridis/core/src/types/Plugin.ts -> src/app/theme/iridis/core/src/types/Pipeline.ts
- src/app/theme/iridis/core/src/types/Pipeline.ts -> src/app/theme/iridis/core/src/types/Registry.ts

---

## src/adapters/AdapterRegistry.ts
- **imports:** src/adapters/cake/adapter.ts, src/adapters/everflow/adapter.ts, src/adapters/google/google.ts, src/adapters/highlevel/highlevel.ts, src/adapters/hubspot/hubspot.ts, src/adapters/klaviyo/klaviyo.ts, src/adapters/mailchimp/mailchimp.ts, src/adapters/meta/meta.ts, src/adapters/redtrack/adapter.ts, src/adapters/taboola/taboola.ts, src/adapters/tiktok/tiktok.ts, src/adapters/tune/adapter.ts, src/adapters/types/AdapterModule.ts, src/coinsort/types/JsonSchemaInterface.ts, src/coinsort/validators/SchemaValidator.ts
- **imported-by:** src/orchestration/ServiceContainer.ts, src/orchestration/Services.ts
- **external:** (none)

## src/adapters/cake/adapter.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/everflow/adapter.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/google/google.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/highlevel/highlevel.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/hubspot/hubspot.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/klaviyo/klaviyo.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/mailchimp/mailchimp.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/meta/meta.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/redtrack/adapter.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/taboola/taboola.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/tiktok/tiktok.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
- **imported-by:** src/adapters/AdapterRegistry.ts
- **external:** (none)

## src/adapters/tune/adapter.ts
- **imports:** src/adapters/types/AdapterModule.ts, src/ontology/LeadographyIris.ts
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
- **imported-by:** src/alerts/AnomalyDetector.ts, src/app/machine/AppEvent.ts, src/app/machine/AppStateType.ts, src/app/myrm/AnomalyList.ts, src/app/myrm/MyrmAgent.ts, src/app/myrm/MyrmState.ts, src/app/panels/AnomalyChart.tsx, src/app/panels/AnomalyChartData.ts, src/app/panels/AnomalyPanel.tsx, src/app/worker/protocol.ts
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
- **imports:** src/app/drilldown/DrilldownScope.ts, src/app/map/MapBottomBar.tsx, src/app/panels/BottomTabBar.tsx, src/app/panels/LeftPanel.tsx, src/app/panels/MyrmPanel.tsx, src/app/panels/ToastHost.tsx, src/app/react/MachineProvider.tsx, src/app/react/shallowEqual.ts, src/app/react/useAppSelector.ts, src/app/react/useDispatch.ts, src/app/stage/MainStage.tsx
- **imported-by:** src/app/main.tsx
- **external:** react

## src/app/dpad/DeckGlobeController.ts
- **imports:** src/app/dpad/MajorityFit.ts, src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/map/LeadoMap.tsx
- **external:** @deck.gl/core

## src/app/dpad/DeckMapController.ts
- **imports:** src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/map/LeadoMap.tsx
- **external:** @deck.gl/core

## src/app/dpad/Dpad.tsx
- **imports:** src/app/stage/useStageController.ts, src/app/ui/Tooltip.tsx, src/app/ui/TooltipContent.tsx, src/app/ui/TooltipTrigger.tsx, src/app/ui/button.tsx, src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/stage/MainStage.tsx
- **external:** react

## src/app/dpad/MajorityFit.ts
- **imports:** (none)
- **imported-by:** src/app/dpad/DeckGlobeController.ts
- **external:** (none)

## src/app/drilldown/DrilldownScope.ts
- **imports:** src/app/lib/SharedDataFilterCombinedType.ts, src/app/lib/SharedDataFilterDimensionType.ts, src/app/lib/SharedDataFilterFieldMapType.ts, src/app/vocab/CountryName.ts, src/app/worker/protocol.ts, src/drilldown/modules/DrillDown.ts, src/drilldown/schema/DrillDownConfig.ts, src/drilldown/typeguards/index.ts
- **imported-by:** src/app/App.tsx, src/app/drilldown/ProjectionDrilldown.ts, src/app/graph/GraphExplorer.tsx, src/app/machine/AppMachine.ts, src/app/map/LeadoMap.tsx, src/app/map/MapLegend.tsx, src/app/map/MapStatRail.tsx, src/app/map/PocketLayerSelection.ts, src/app/myrm/MyrmCapabilityExecutor.ts, src/app/myrm/PocketNav.ts, src/app/myrm/ProjectionNarration.ts, src/app/panels/AnomalyPanel.tsx, src/app/panels/AskPanel.tsx, src/app/panels/DataGapPanel.tsx, src/app/panels/DrilldownControlsPanel.tsx, src/app/panels/DrilldownPanel.tsx, src/app/panels/ExperimentDeepLink.ts, src/app/panels/ExperimentsPanel.tsx, src/app/panels/PocketsPanel.tsx, src/app/panels/RejectPanel.tsx, src/app/panels/ToastHost.tsx, src/myrm/MyrmActions.ts
- **external:** (none)

## src/app/drilldown/ProjectionDrilldown.ts
- **imports:** src/app/drilldown/DrilldownScope.ts, src/app/machine/AppEvent.ts, src/app/worker/protocol.ts, src/drilldown/schema/DrillDownConfig.ts
- **imported-by:** src/app/panels/AnomalyPanel.tsx, src/app/panels/AskPanel.tsx, src/app/panels/DataGapPanel.tsx, src/app/panels/ExperimentsPanel.tsx, src/app/panels/PocketsPanel.tsx, src/app/panels/RejectPanel.tsx
- **external:** (none)

## src/app/graph/CosmosController.ts
- **imports:** src/interfaces/ViewControllerInterface.ts
- **imported-by:** src/app/graph/GraphExplorer.tsx
- **external:** @cosmos.gl/graph

… [truncated: showing ~1993 of 58132 estimated tokens; raise --max-tokens to see more]