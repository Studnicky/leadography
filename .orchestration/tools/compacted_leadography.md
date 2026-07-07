# Project Compaction: leadography
> Structural skeleton — function signatures, type shapes, import/export maps
> Generated: 2026-07-07T17:40:57.801Z | SHA: 48ed1890 | Source: src
---

## Stats
| Metric | Count |
| --- | --- |
| Files | 828 |
| Functions | 4595 |
| Types | 1520 |
| Classes | 449 |

## Entry Points
- src/alerts/index.ts
- src/app/graph/GraphExplorer.tsx
- src/app/io/StreamDownload.ts
- src/app/lib/SharedDataFilter.ts
- src/app/main.tsx
- src/app/map/BboxQuantizer.ts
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
- src/dimensions/time.ts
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
- <arrow>()
- <arrow>(field)
- <arrow>()
- <arrow>()
- <arrow>()
- <arrow>(adapter, index)
- shapeMaskFor(record: Record<string, unknown>): bigint
- candidateBitsFor(shapeMask: bigint): number
- requiredValuesMatch(entry: ShapeEntryType, record: Record<string, unknown>): boolean
- unknownResult(): ClassificationResultType
- singleResult(id: string): ClassificationResultType
- ambiguousResult(matchedIds: string[]): ClassificationResultType
- adapterByIndex(index: number): ShapeEntryType | undefined
- constructor()
- <arrow>(entry)
- all(): readonly AdapterModule.Type[]
- byId(args: { 'id': string }): AdapterModule.Type | undefined
- classify(args: { 'record': Record<string, unknown> }): ClassificationResultType
- <method>(index: number): void
- all(): readonly AdapterModule.Type[]
- byId(args: { 'id': string }): AdapterModule.Type | undefined
- classify(args: { 'record': Record<string, unknown> }): {
    'matchedIds': string[];
    'model': string;
    'passCount': number;
  }
- createClassifier(): AdapterClassifierType

### Types
- type-alias DetectionSchemaType { 0 members }
- type-alias ClassificationResultType { 0 members }
- type-alias ShapeEntryType { 0 members }
- type-alias AdapterClassifierType { 0 members }
- class AdapterClassifier { 9 members }

### Exports
- export variable AdapterRegistry

---

## src/adapters/CanonicalFieldParser.ts

### Imports
- ../time/CanonicalDate.js

### Functions
- static amount(raw: string | number | null | undefined): number | null
- static epochMs(raw: unknown): number | null
- static status(raw: string | undefined): string | null
- static timestamp(raw: unknown): string | null
- static nullable(raw: string | undefined): string | null
- static coord(raw: number | string | null | undefined): number | null
- normalizeAmount(raw: string | number | null | undefined): number | null
- normalizeCommonBool(raw: string | undefined): boolean | null
- normalizeCoord(raw: number | string | null | undefined): number | null
- normalizeGoogleDevice(raw: string | undefined): string | null
- normalizeIsoCurrency(raw: string | undefined): string | null
- normalizeNullableString(raw: string | undefined): string | null
- normalizeNonNegativeNumber(raw: string | undefined): number | null
- normalizeNumericString(raw: unknown): string
- normalizeNumber(raw: string | undefined): number | null
- normalizeStatus(raw: string | undefined): string | null
- normalizeTruthFlag(raw: unknown): string
- normalizeTrimmedString(raw: string | undefined): string | null
- normalizeEpochMs(raw: unknown): number | null
- normalizeAdaptiveTimestamp(raw: unknown): string | null
- normalizeAdDateTimestamp(raw: unknown): string | null
- normalizeAffiliateMixedTimestamp(raw: unknown): string | null
- normalizeHighlevelCreatedTimestamp(raw: unknown): string | null
- normalizeHubspotCreateDateTimestamp(raw: unknown): string | null
- normalizeIsoDateTimestamp(raw: unknown): string | null
- normalizeIsoInstantTimestamp(raw: unknown): string | null
- normalizeRedtrackDateTimeTimestamp(raw: unknown): string | null
- normalizeSqlDateTimeTimestamp(raw: unknown): string | null
- normalizeTuneDateTimeTimestamp(raw: unknown): string | null
- normalizeUsSlashDateTimestamp(raw: unknown): string | null
- constructor(entries: readonly TimestampParserEntry[])
- <arrow>(entry)
- normalize(raw: unknown): string | null
- constructor(entries: readonly TimestampParserEntry[], windowSize: number)
- <arrow>(entry)
- <arrow>(_entry, index)
- normalize(raw: unknown): string | null
- <method>(index: number): void
- normalizeTimestamp(raw: unknown, parse: TimestampParser): string | null
- parseIsoDate(text: string): string | null
- parseIsoInstant(text: string): string | null
- parseSqlDateTime(text: string): string | null
- parseUsSlashDate(text: string): string | null
- hasIsoDateShape(text: string): boolean
- hasIsoDatePrefix(text: string): boolean
- isDigitAt(text: string, index: number): boolean
- digitAt(text: string, index: number): number
- readFixedNumber(text: string, start: number, end: number): number
- read2(text: string, start: number): number
- read4(text: string, start: number): number
- hasValidDateParts(year: number, month: number, day: number): boolean
- daysInMonth(year: number, month: number): number
- isLeapYear(year: number): boolean
- padSlashPart(value: string): string

### Types
- class CanonicalFieldParser { 8 members }
- type-alias TimestampParser { 0 members }
- type-alias TimestampParserEntry { 0 members }
- class TimestampNormalizerChain { 3 members }
- class TimestampNormalizerLoop { 8 members }

### Exports
- export class CanonicalFieldParser

---

## src/adapters/cake/adapter.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(input)
- <arrow>(input)

### Exports
- export variable Adapter

---

## src/adapters/everflow/adapter.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(input)
- <arrow>(input)

### Exports
- export variable Adapter

---

## src/adapters/google/google.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(input)
- <arrow>(input)

### Exports
- export variable Google

---

## src/adapters/highlevel/highlevel.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(<unknown>)
- <arrow>(<unknown>)

### Exports
- export variable Highlevel

---

## src/adapters/hubspot/hubspot.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(<unknown>)
- <arrow>(<unknown>)

### Exports
- export variable Hubspot

---

## src/adapters/klaviyo/klaviyo.ts

### Imports
- ../../ontology/LeadographyIris.js
- ../CanonicalFieldParser.js
- ../types/AdapterModule.js

### Functions
- <arrow>(<unknown>)
- <arrow>(<unknown>)

### Exports
- export variable Klaviyo

---

… [truncated: showing ~2992 of 126406 estimated tokens; raise --max-tokens to see more]