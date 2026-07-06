# Project Compaction: leadography
> Structural skeleton — function signatures, type shapes, import/export maps
> Generated: 2026-07-06T17:27:53.722Z | SHA: a17e1ae | Source: src
---

## Stats
| Metric | Count |
| --- | --- |
| Files | 810 |
| Functions | 4412 |
| Types | 1479 |
| Classes | 444 |

## Entry Points
- src/alerts/index.ts
- src/app/graph/GraphExplorer.tsx
- src/app/io/StreamDownload.ts
- src/app/lib/SharedDataFilter.ts
- src/app/main.tsx
- src/app/map/HeatmapBaker.ts
- src/app/map/LeadoMap.tsx
- src/app/map/plottablePockets.ts
- src/app/map/worldAtlas.d.ts
- src/app/panels/DrilldownPanel.tsx
- src/app/react/useAppState.ts
- src/app/react/useDebouncedCallback.ts
- src/app/templates/action/ActionButton.tsx
- src/app/templates/chart/ChartDataEquivalent.tsx
- src/app/templates/data/ResultSection.tsx
- src/app/templates/data/ResultWindowFooter.tsx
- src/app/templates/data/RowAction.tsx
- src/app/templates/disclosure/ContextualHelp.tsx
- src/app/templates/disclosure/TechnicalDetail.tsx
- src/app/templates/feedback/FeedbackMessage.tsx
- src/app/templates/form/CommandSearchFrame.tsx
- src/app/templates/form/FieldFrame.tsx
- src/app/templates/layout/LayoutGeometry.ts
- src/app/templates/layout/MotionToken.ts
- src/app/templates/layout/StackingLayer.ts
- src/app/templates/vocab/TaxonomyLegendRow.tsx
- src/app/theme/iridis/contrast/src/ContrastPlugin.ts
- src/app/theme/iridis/core/src/engine/index.ts
- src/app/theme/iridis/core/src/math/ClusterDeltaEMerge.ts
- src/app/theme/iridis/core/src/math/ClusterMedianCut.ts
- src/app/theme/iridis/core/src/math/ClusterMedianCutWeighted.ts
- src/app/theme/iridis/core/src/math/ContrastText.ts
- src/app/theme/iridis/core/src/math/Desaturate.ts
- src/app/theme/iridis/core/src/math/HexToRgb.ts
- src/app/theme/iridis/core/src/math/HueShift.ts
- src/app/theme/iridis/core/src/math/MixHsl.ts
- src/app/theme/iridis/core/src/math/MixOklch.ts
- src/app/theme/iridis/core/src/math/MixSrgb.ts
- src/app/theme/iridis/core/src/math/OklchToRgb.ts
- src/app/theme/iridis/core/src/math/RgbToOklch.ts
- src/app/theme/iridis/core/src/math/Saturate.ts
- src/app/theme/iridis/core/src/math/index.ts
- src/app/theme/iridis/core/src/model/ToCssVarName.ts
- src/app/theme/iridis/core/src/model/getOrCreateMetadata.ts
- src/app/theme/iridis/core/src/model/getOrCreateOutput.ts
- src/app/theme/iridis/core/src/model/index.ts
- src/app/theme/iridis/core/src/registry/index.ts
- src/app/theme/iridis/core/src/tasks/index.ts
- src/app/theme/iridis/core/src/types/SchemaDerived.ts
- src/app/theme/iridis/core/src/types/Validation.ts
- src/app/theme/iridis/stylesheet/src/StylesheetPlugin.ts
- src/app/ui/Card.tsx
- src/app/ui/CardAction.tsx
- src/app/ui/CardContent.tsx
- src/app/ui/CardDescription.tsx
- src/app/ui/CardFooter.tsx
- src/app/ui/CardHeader.tsx
- src/app/ui/CardTitle.tsx
- src/app/ui/Dialog.tsx
- src/app/ui/DialogClose.tsx
- src/app/ui/DialogContent.tsx
- src/app/ui/DialogDescription.tsx
- src/app/ui/DialogFooter.tsx
- src/app/ui/DialogHeader.tsx
- src/app/ui/DialogTitle.tsx
- src/app/ui/DialogTrigger.tsx
- src/app/ui/DropdownMenuCheckboxItem.tsx
- src/app/ui/DropdownMenuGroup.tsx
- src/app/ui/DropdownMenuLabel.tsx
- src/app/ui/DropdownMenuPortal.tsx
- src/app/ui/DropdownMenuRadioGroup.tsx
- src/app/ui/DropdownMenuRadioItem.tsx
- src/app/ui/DropdownMenuSeparator.tsx
- src/app/ui/DropdownMenuShortcut.tsx
- src/app/ui/DropdownMenuSub.tsx
- src/app/ui/DropdownMenuSubContent.tsx
- src/app/ui/DropdownMenuSubTrigger.tsx
- src/app/ui/SelectGroup.tsx
- src/app/ui/SelectLabel.tsx
- src/app/ui/SelectSeparator.tsx
- src/app/ui/TableCaption.tsx
- src/app/ui/TableFooter.tsx
- src/app/ui/TableHead.tsx
- src/app/ui/separator.tsx
- src/app/ui/skeleton.tsx
- src/app/ui/textarea.tsx
- src/app/vite-env.d.ts
- src/app/vocab/SeverityVocab.ts
- src/coinsort/ajv-formats-augment.d.ts
- src/coinsort/constants/index.ts
- src/coinsort/errors/ConfigurationErrorCode.ts
- src/coinsort/errors/RegistryError.ts
- src/coinsort/errors/RegistryErrorCode.ts
- src/coinsort/errors/SchemaErrorOptsType.ts
- src/coinsort/interfaces/index.ts
- src/coinsort/types/AjvInstance.ts
- src/coinsort/types/index.ts
- src/dimensions/h3.ts
- src/drilldown/config/patterns.ts
- src/drilldown/modules/rules/partitionEngine.ts
- src/drilldown/modules/rules/ruleGenerator.ts
- src/drilldown/modules/rules/ruleValidator.ts
- src/drilldown/modules/rules/sortEngine.ts
- src/geo/CallingCode.ts
- src/geo/CountryLocale.ts
- src/geo/LocaleTimezone.ts
- src/geo/tz-lookup.d.ts
- src/graph/GraphMutex.ts
- src/graph/SparqlResultsCodec.ts
- src/graph/correlationWrite.ts
- src/graph/sparql/index.ts
- src/llm/schemas/EntitySameAs.ts
- src/llm/schemas/EnumMapping.ts
- src/llm/schemas/FieldExtraction.ts
- src/llm/schemas/PlaceResolution.ts
- src/ontology/LeadographySources.ts
- src/ontology/LeadographyTbox.ts
- src/orchestration/BusEmbedRunner.ts
- src/orchestration/CampaignCommitPlannerWorker.ts
- src/orchestration/FinalizeDerivedStateWorker.ts
- src/orchestration/PocketRescoreWorker.ts
- src/orchestration/vite-worker-url.d.ts
- src/orchestration/worker.ts
- src/schemas/CurrencyType.ts
- src/schemas/DeviceType.ts
- src/schemas/PlatformType.ts
- src/schemas/ProvenanceTypeType.ts
- src/schemas/RecordTypeType.ts
- src/schemas/StatusType.ts
- src/schemas/analysis/Recommendation.ts
- src/schemas/analysis/TrafficSegment.ts
- src/schemas/analysis/index.ts
- src/scoring/internal/disagreement.ts
- src/scoring/internal/trend.ts
- src/semantic/wa-sqlite-idb.d.ts
- src/storage/StorageKeyType.ts

---

## src/adapters/AdapterRegistry.ts

### Imports
- ../coinsort/types/JsonSchemaInterface.js
- ../coinsort/validators/SchemaValidator.js
- ./cake/adapter.js
- ./everflow/adapter.js
- ./google/google.js
- ./highlevel/highlevel.js
- ./hubspot/hubspot.js
- ./klaviyo/klaviyo.js
- ./mailchimp/mailchimp.js
- ./meta/meta.js
- ./redtrack/adapter.js
- ./taboola/taboola.js
- ./tiktok/tiktok.js
- ./tune/adapter.js
- ./types/AdapterModule.js

### Functions
- <arrow>(a)
- <arrow>(a)
- all(): readonly AdapterModule.Type[]
- byId(args: { 'id': string }): AdapterModule.Type | undefined
- classify(args: { 'record': Record<string, unknown> }): {
    'matchedIds': string[];
    'model': string;
    'passCount': number;
  }

### Exports
- export variable AdapterRegistry

---

## src/adapters/cake/adapter.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../types/AdapterModule.js

### Functions
- static parse(s: string | undefined): number | null
- static normalize(s: string | undefined): string | null
- static parse(s: string | undefined): string | null
- static parseMs(s: string | undefined): number | null
- <arrow>(s: string | undefined): string | null
- static parse(v: number | string | null | undefined): number | null
- <arrow>(input)
- <arrow>(input)

### Types
- class Amount { 1 members }
- class Status { 1 members }
- class Timestamp { 2 members }
- class Coord { 1 members }

### Exports
- export variable Adapter

---

## src/adapters/everflow/adapter.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../types/AdapterModule.js

### Functions
- static parse(s: number | string | null | undefined): number | null
- static normalize(s: string | undefined): string | null
- static parse(s: string | null | undefined): string | null
- static parseMs(s: string | undefined): number | null
- <arrow>(s: string | null | undefined): string | null
- static parse(s: number | string | null | undefined): number | null
- <arrow>(input)
- <arrow>(input)

### Types
- class Amount { 1 members }
- class Status { 1 members }
- class Timestamp { 2 members }
- class Coord { 1 members }

### Exports
- export variable Adapter

---

## src/adapters/google/google.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../types/AdapterModule.js

### Functions
- <arrow>(input: { readonly 'raw': string | undefined }): number | null
- <arrow>(input: { readonly 'raw': string | undefined }): string | null
- <arrow>(input: { readonly 'raw': string | undefined }): string | null
… [truncated: showing ~1999 of 121749 estimated tokens; raise --max-tokens to see more]