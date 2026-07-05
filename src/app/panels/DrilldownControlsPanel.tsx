/**
 * DrilldownControlsPanel — active drilldown scope editing for the left rail.
 * The section edits the current filters and grouping order through the FSM:
 * property switches change the active grouping order and the filter toggles
 * write exact-value drilldown filters against the real discovered values.
 *
 * @module
 */

import { ArrowDownIcon, ArrowUpIcon, RefreshCwIcon } from 'lucide-react';
import * as React from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { SharedDataFilterCombinedType } from '../lib/SharedDataFilterCombinedType.js';
import type { SharedDataFilterDimensionType } from '../lib/SharedDataFilterDimensionType.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDebouncedControl } from '../react/useDebouncedControl.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { DualSlider } from '../ui/DualSlider.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Label } from '../ui/label.js';
import { MultiSelect } from '../ui/MultiSelect.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { Switch } from '../ui/switch.js';
import { Humanize } from '../vocab/Humanize.js';
import { TierVocab } from '../vocab/TierVocab.js';

type DrilldownPropertyType = Protocol.DrilldownPropertyType;
type DrilldownScopeType = Protocol.DrilldownScopeType;
type DrilldownPropertyTypeName = DrilldownPropertyType['type'];
type DrilldownPropertyCategoryType = DrilldownPropertyTypeName | 'ip' | 'semver';
type DateGranularityType = (typeof DATE_GRANULARITIES)[number];

type SortOptionType = {
  readonly 'key': string;
  readonly 'label': string;
};

type FilterValueOptionType = {
  readonly 'count': number;
  readonly 'value': string;
};
type OpenCardinalityDimensionType = Exclude<SharedDataFilterDimensionType, 'tier'>;

const GROUP_COUNT_KEY = '$groupCount';
const GROUP_KEY_KEY = '$groupKey';
const SORT_OPTIONS: readonly SortOptionType[] = [
  { 'key': GROUP_COUNT_KEY, 'label': 'Group count' },
  { 'key': GROUP_KEY_KEY, 'label': 'Group key' }
];

const DATE_GRANULARITIES = ['day', 'month', 'quarter', 'week', 'year'] as const;
const CIDR_OPTIONS = [8, 16, 24] as const;
const COUNT_RANGE = { 'max': 20, 'min': 2 } as const;
const PREFIX_RANGE = { 'max': 8, 'min': 1 } as const;
const SLIDER_COMMIT_DELAY_MS = 200;
const IPV4_SAMPLE_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const SEMVER_SAMPLE_PATTERN = /^v?\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?$/;
const OPEN_DIMENSIONS: readonly OpenCardinalityDimensionType[] = ['country', 'device', 'geo', 'source'];
const SCOPE_DIMENSIONS: readonly SharedDataFilterDimensionType[] = ['tier', ...OPEN_DIMENSIONS];

const DIMENSION_LABEL: Record<SharedDataFilterDimensionType, string> = {
  'country': 'Country',
  'device': 'Device',
  'geo': 'Geo',
  'source': 'Source',
  'tier': 'Tier'
};

class Granularity {
  static merge(base: DrillDownConfig.Type, patch: Partial<NonNullable<DrillDownConfig.Type['granularity']>>): DrillDownConfig.Type {
    const nextGranularity = { ...(base.granularity ?? {}), ...patch };
    const hasGranularity = Object.keys(nextGranularity).length > 0;
    if (!hasGranularity) {
      const { 'granularity': _ignored, ...rest } = base;
      return rest;
    }
    return { ...base, 'granularity': nextGranularity };
  }
}

function allUnrestrictedFilter(tier: SharedDataFilterCombinedType['tier']): SharedDataFilterCombinedType {
  const allEnabled = {} as SharedDataFilterCombinedType['tier'];
  for (const key of Object.keys(tier) as (keyof typeof tier)[]) { allEnabled[key] = true; }
  return { 'country': null, 'device': null, 'geo': null, 'source': null, 'tier': allEnabled };
}

const SET_OPEN_DIMENSION: Record<OpenCardinalityDimensionType, (
  filter: SharedDataFilterCombinedType,
  values: ReadonlySet<string> | null
) => SharedDataFilterCombinedType> = {
  'country': (filter, values) => { return { ...filter, 'country': values }; },
  'device': (filter, values) => { return { ...filter, 'device': values }; },
  'geo': (filter, values) => { return { ...filter, 'geo': values }; },
  'source': (filter, values) => { return { ...filter, 'source': values }; }
};

function replaceSort(base: DrillDownConfig.Type, key: string | null, direction: 'asc' | 'desc'): DrillDownConfig.Type {
  if (key === null) {
    const { 'sort': _ignored, ...rest } = base;
    return rest;
  }
  return { ...base, 'sort': [{ 'direction': direction, 'property': key }] };
}

function sortFilterValues(values: readonly FilterValueOptionType[], selected: readonly string[]): string[] {
  const order = new Map<string, number>();
  values.forEach((option, index) => { order.set(option.value, index); });
  return [...selected].sort((a, b) => {
    const aIndex = order.get(a) ?? Number.MAX_SAFE_INTEGER;
    const bIndex = order.get(b) ?? Number.MAX_SAFE_INTEGER;
    if (aIndex !== bIndex) {
      return aIndex - bIndex;
    }
    return a.localeCompare(b);
  });
}

class ValueFilter {
  static update(base: DrillDownConfig.Type, property: string, values: readonly string[]): DrillDownConfig.Type {
    const nextFilters = (base.filter ?? []).filter((filter) => {
      return filter.type !== 'value' || filter.property !== property;
    });
    if (values.length === 0) {
      if (nextFilters.length === 0) {
        const { 'filter': _ignored, ...rest } = base;
        return rest;
      }
      return { ...base, 'filter': nextFilters };
    }
    return {
      ...base,
      'filter': [
        ...nextFilters,
        {
          'operator': 'include',
          'property': property,
          'type': 'value',
          'values': [...values]
        }
      ]
    };
  }
}

function propertyHasValueMatch(property: DrilldownPropertyType, pattern: RegExp): boolean {
  const values = property.valueOptions ?? [];
  return values.some((option) => { const result = pattern.test(option.value.trim());
    return result; });
}

class PropertyCounts {
  static get(properties: readonly DrilldownPropertyType[]): Record<DrilldownPropertyCategoryType, number> {
    const counts: Record<DrilldownPropertyCategoryType, number> = {
      'array': 0,
      'boolean': 0,
      'date': 0,
      'ip': 0,
      'null': 0,
      'number': 0,
      'object': 0,
      'semver': 0,
      'string': 0
    };
    for (const property of properties) {
      counts[property.type]++;
      if (property.type === 'string' && propertyHasValueMatch(property, IPV4_SAMPLE_PATTERN)) {
        counts.ip++;
      }
      if (property.type === 'string' && propertyHasValueMatch(property, SEMVER_SAMPLE_PATTERN)) {
        counts.semver++;
      }
    }
    return counts;
  }
}

function sortByDiscovery(recommended: readonly string[], current: readonly DrilldownPropertyType[]): readonly DrilldownPropertyType[] {
  const priority = new Map<string, number>();
  recommended.forEach((name, index) => { priority.set(name, index); });
  return [...current].sort((a, b) => {
    const aPriority = priority.get(a.name) ?? Number.MAX_SAFE_INTEGER;
    const bPriority = priority.get(b.name) ?? Number.MAX_SAFE_INTEGER;
    if (aPriority !== bPriority) {
      return aPriority - bPriority;
    }
    return a.name.localeCompare(b.name);
  });
}

function sortKeyLabel(key: string | null): string {
  if (key === null) {
    return 'Default';
  }
  const staticOption = SORT_OPTIONS.find((option) => { return option.key === key; });
  if (staticOption !== undefined) {
    return staticOption.label;
  }
  return Humanize.label(key);
}

function currentGroupBy(discovery: Protocol.DrilldownDiscoveryType | null, groupBy: readonly string[], config: DrillDownConfig.Type): readonly string[] {
  if (groupBy.length > 0) {
    return groupBy;
  }
  if ((config.propertyPriority ?? []).length > 0) {
    return config.propertyPriority ?? [];
  }
  return discovery?.selectedGrouping ?? [];
}

function currentScope(state: { 'drilldownScope': DrilldownScopeType | null; 'selectedPocketId': string | null; }): DrilldownScopeType | null {
  if (state.drilldownScope !== null) {
    return state.drilldownScope;
  }
  if (state.selectedPocketId !== null) {
    return { 'kind': 'pocket', 'pocketId': state.selectedPocketId };
  }
  return DrilldownScope.all();
}

class Count {
  static format(value: number): string {
    const result = value.toLocaleString();
    return result;
  }
}

function propertyOrderIndex(grouping: readonly string[], name: string): number {
  const index = grouping.indexOf(name);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

function moveItem(items: readonly string[], index: number, delta: -1 | 1): string[] {
  const next = [...items];
  const target = index + delta;
  if (target < 0 || target >= next.length) {
    return next;
  }
  const from = next[index];
  const to = next[target];
  if (from === undefined || to === undefined) {
    return next;
  }
  next[index] = to;
  next[target] = from;
  return next;
}

function _TypeSelect({
  currentValue,
  disabled = false,
  helpText,
  label,
  onChange,
  options
}: {
  readonly 'currentValue': string;
  readonly 'disabled'?: boolean;
  readonly 'helpText'?: string;
  readonly 'label': string;
  readonly 'onChange': (value: string) => void;
  readonly 'options': readonly string[];
}): React.JSX.Element {
  return (
    <div className='space-y-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <Label className='type-label'>{label}</Label>
        <span className='type-value'>{currentValue}</span>
      </div>
      <Select disabled={disabled} onValueChange={onChange} value={currentValue}>
        <SelectTrigger size='sm' className='w-full type-label'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => { return <SelectItem key={option} value={option}>{option}</SelectItem>; })}
        </SelectContent>
      </Select>
      {helpText !== undefined && <p className='type-hint'>{helpText}</p>}
    </div>
  );
}

function _CountSlider({
  currentValue,
  disabled = false,
  helpText,
  label,
  max,
  min,
  onChange
}: {
  readonly 'currentValue': number;
  readonly 'disabled'?: boolean;
  readonly 'helpText'?: string;
  readonly 'label': string;
  readonly 'max': number;
  readonly 'min': number;
  readonly 'onChange': (value: number) => void;
}): React.JSX.Element {
  const [localValue, setLocalValue] = useDebouncedControl(currentValue, onChange, SLIDER_COMMIT_DELAY_MS);
  return (
    <div className='space-y-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <Label className='type-label'>{label}</Label>
        <span className='type-value'>{Count.format(localValue)}</span>
      </div>
      <DualSlider
        disabled={disabled}
        max={max}
        min={min}
        step={1}
        thumbLabels={[label]}
        value={[localValue]}
        onValueChange={(next) => {
          const nextValue = next[0] ?? localValue;
          setLocalValue(nextValue);
        }}
      />
      {helpText !== undefined && <p className='type-hint'>{helpText}</p>}
    </div>
  );
}

function _PropertyRow({
  config,
  enabled,
  index,
  onMove,
  onToggle,
  property,
  selectedCount
}: {
  readonly 'config': DrillDownConfig.Type;
  readonly 'enabled': boolean;
  readonly 'index': number | null;
  readonly 'onMove': (name: string, direction: -1 | 1) => void;
  readonly 'onToggle': (name: string, enabled: boolean) => void;
  readonly 'property': DrilldownPropertyType;
  readonly 'selectedCount': number;
}): React.JSX.Element {
  const moveUpDisabled = enabled === false || index === null || index === 0;
  const moveDownDisabled = enabled === false || index === null || index >= selectedCount - 1;
  const coverage = `${Math.round(property.coverage * 100)}% coverage`;
  const cardinality = `${property.cardinality.toLocaleString()} values`;
  const orderLabel = enabled && index !== null ? `Group ${String(index + 1)}` : 'Not grouped';
  const typeAction = property.type === 'date'
    ? 'Date buckets'
    : property.type === 'number'
      ? 'Numeric buckets'
      : property.type === 'string'
        ? 'Value or prefix buckets'
        : 'Exact grouping';

  return (
    <div className='grid gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-2'>
      <div className='grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2'>
        <div className='min-w-0'>
          <div className='flex min-w-0 items-center gap-2'>
            <span className='type-label min-w-0 truncate'>{Humanize.label(property.name)}</span>
            <Badge variant='outline' className='type-value shrink-0'>{Humanize.label(property.type)}</Badge>
          </div>
          <p className='type-hint truncate'>{orderLabel}</p>
        </div>
        <div className='flex shrink-0 items-center gap-1' aria-label={`Sort order for ${Humanize.label(property.name)}`}>
          <Button
            type='button'
            variant='ghost'
            size='iconCompact'
            disabled={moveUpDisabled}
            onClick={() => { onMove(property.name, -1); }}
            aria-label={`Move ${Humanize.label(property.name)} up`}
          >
            <ArrowUpIcon aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='iconCompact'
            disabled={moveDownDisabled}
            onClick={() => { onMove(property.name, 1); }}
            aria-label={`Move ${Humanize.label(property.name)} down`}
          >
            <ArrowDownIcon aria-hidden='true' />
          </Button>
        </div>
        <Switch checked={enabled} onCheckedChange={(checked) => { onToggle(property.name, checked === true); }} aria-label={`Group by ${Humanize.label(property.name)}`} />
      </div>
      <div className='grid grid-cols-2 gap-1 text-[11px] text-[var(--foreground-muted)]'>
        <span className='truncate'>{coverage}</span>
        <span className='truncate text-right'>{cardinality}</span>
        <span className='col-span-2 truncate'>{typeAction}</span>
        {config.propertyPriority?.includes(property.name) === true && <span className='col-span-2 truncate text-[var(--primary)]'>Recommended grouping</span>}
      </div>
    </div>
  );
}

function _FilterRow({
  config,
  onChange,
  property
}: {
  readonly 'config': DrillDownConfig.Type;
  readonly 'onChange': (next: DrillDownConfig.Type) => void;
  readonly 'property': DrilldownPropertyType;
}): React.JSX.Element {
  const options = property.valueOptions ?? [];
  const currentRule = (config.filter ?? []).find((filter) => { return filter.property === property.name && filter.type === 'value'; });
  const values = currentRule?.type === 'value' ? currentRule.values : [];
  const valueOptions = options.map((option) => {
    return {
      'label': `${option.value} · ${option.count.toLocaleString()}`,
      'value': option.value
    };
  });
  const disabled = valueOptions.length === 0;

  return (
    <div className='rounded border border-[var(--border-subtle)] px-2 py-2 space-y-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <div className='min-w-0'>
          <p className='type-label truncate'>{Humanize.label(property.name)}</p>
          <p className='type-hint'>{Humanize.label(property.type)} · {property.cardinality.toLocaleString()} values</p>
        </div>
        <Badge variant='outline' className='type-value shrink-0'>{Math.round(property.coverage * 100)}%</Badge>
      </div>
      <MultiSelect
        disabled={disabled}
        options={valueOptions}
        placeholder={disabled ? 'No discovered values' : 'Filter values'}
        values={values}
        onChange={(next) => {
          const nextValues = sortFilterValues(options, next);
          onChange(ValueFilter.update(config, property.name, nextValues));
        }}
      />
      {disabled ? (
        <p className='type-hint'>No exact values discovered yet for this field.</p>
      ) : (
        <p className='type-hint'>{options.length.toLocaleString()} value{options.length === 1 ? '' : 's'} discovered</p>
      )}
    </div>
  );
}

type ScopeCommitFnType = (dimension: SharedDataFilterDimensionType, proposed: SharedDataFilterCombinedType) => void;

function _ScopeTierControl<T>({ commit, fieldMap, filterState, rows }: {
  readonly 'commit': ScopeCommitFnType;
  readonly 'fieldMap': SharedDataFilterFieldMapType<T>;
  readonly 'filterState': SharedDataFilterCombinedType;
  readonly 'rows': readonly T[];
}): React.JSX.Element {
  const tiers = TierVocab.all();
  const validNow = DrilldownScope.facetOptions(rows, filterState, fieldMap, 'tier');
  const options = tiers.map((t) => { return { 'invalid': !validNow.has(t.tier), 'label': t.label, 'value': t.tier }; });
  const values = tiers.filter((t) => { const result = filterState.tier[t.tier];
    return result; }).map((t) => { const result = t.tier;
    return result; });

  function handleChange(next: string[]): void {
    const nextSet = new Set(next);
    const nextTier = {} as SharedDataFilterCombinedType['tier'];
    for (const t of tiers) { nextTier[t.tier] = nextSet.has(t.tier); }
    commit('tier', { ...filterState, 'tier': nextTier });
  }

  return (
    <MultiSelect
      options={options}
      values={values}
      onChange={handleChange}
      placeholder={DIMENSION_LABEL.tier}
    />
  );
}

function _ScopeOpenFilterControl<T>({ commit, dimension, fieldMap, filterState, rows }: {
  readonly 'commit': ScopeCommitFnType;
  readonly 'dimension': OpenCardinalityDimensionType;
  readonly 'fieldMap': SharedDataFilterFieldMapType<T>;
  readonly 'filterState': SharedDataFilterCombinedType;
  readonly 'rows': readonly T[];
}): React.JSX.Element {
  const universe = DrilldownScope.facetOptions(rows, allUnrestrictedFilter(filterState.tier), fieldMap, dimension);
  const validNow = DrilldownScope.facetOptions(rows, filterState, fieldMap, dimension);
  const options = [...universe].sort().map((value) => { return { 'invalid': !validNow.has(value), 'label': value, 'value': value }; });
  const allowList = filterState[dimension];
  const values = allowList === null ? [] : [...allowList];

  function handleChange(next: string[]): void {
    const nextValues = next.length === 0 ? null : new Set(next);
    commit(dimension, SET_OPEN_DIMENSION[dimension](filterState, nextValues));
  }

  return (
    <MultiSelect
      options={options}
      values={values}
      onChange={handleChange}
      placeholder={DIMENSION_LABEL[dimension]}
    />
  );
}

function _TypeControls({
  config,
  onChange,
  propertyCounts
}: {
  readonly 'config': DrillDownConfig.Type;
  readonly 'onChange': (next: DrillDownConfig.Type) => void;
  readonly 'propertyCounts': Record<DrilldownPropertyCategoryType, number>;
}): React.JSX.Element {
  const granularity = config.granularity ?? {};
  const canGroupDates = propertyCounts.date > 0;
  const canGroupNumbers = propertyCounts.number > 0;
  const canGroupStrings = propertyCounts.string > 0;
  const canGroupIps = propertyCounts.ip > 0;
  const canGroupSemvers = propertyCounts.semver > 0;

  return (
    <div className='grid gap-3'>
      <_TypeSelect
        currentValue={granularity.date ?? 'month'}
        label='Date granularity'
        onChange={(value) => { onChange(Granularity.merge(config, { 'date': value as DateGranularityType })); }}
        options={DATE_GRANULARITIES}
        disabled={canGroupDates === false}
        helpText={canGroupDates ? `${propertyCounts.date.toLocaleString()} date field${propertyCounts.date === 1 ? '' : 's'} discovered` : 'No date fields discovered yet'}
      />
      <_CountSlider
        currentValue={granularity.count ?? 5}
        label='Numeric buckets'
        max={COUNT_RANGE.max}
        min={COUNT_RANGE.min}
        onChange={(value) => { onChange(Granularity.merge(config, { 'count': value })); }}
        disabled={canGroupNumbers === false}
        helpText={canGroupNumbers ? `${propertyCounts.number.toLocaleString()} numeric field${propertyCounts.number === 1 ? '' : 's'} discovered` : 'No numeric fields discovered yet'}
      />
      <_CountSlider
        currentValue={granularity.prefix ?? 1}
        label='String prefix'
        max={PREFIX_RANGE.max}
        min={PREFIX_RANGE.min}
        onChange={(value) => { onChange(Granularity.merge(config, { 'prefix': value })); }}
        disabled={canGroupStrings === false}
        helpText={canGroupStrings ? `${propertyCounts.string.toLocaleString()} string field${propertyCounts.string === 1 ? '' : 's'} discovered` : 'No string fields discovered yet'}
      />
      <_TypeSelect
        currentValue={String(granularity.cidr ?? 24)}
        label='IP prefix'
        onChange={(value) => { onChange(Granularity.merge(config, { 'cidr': Number(value) })); }}
        options={CIDR_OPTIONS.map((value) => { const result = String(value);
          return result; })}
        disabled={canGroupIps === false}
        helpText={canGroupIps ? `${propertyCounts.ip.toLocaleString()} IP field${propertyCounts.ip === 1 ? '' : 's'} discovered` : 'No IP fields discovered yet'}
      />
      <div className='space-y-1.5'>
        <Label className='type-label'>Semver grouping</Label>
        <p className='type-hint'>{canGroupSemvers ? `${propertyCounts.semver.toLocaleString()} semantic version field${propertyCounts.semver === 1 ? '' : 's'} discovered` : 'No semantic version fields discovered yet'}</p>
      </div>
    </div>
  );
}

function _SortControl({
  config,
  discovery,
  onChange
}: {
  readonly 'config': DrillDownConfig.Type;
  readonly 'discovery': Protocol.DrilldownDiscoveryType | null;
  readonly 'onChange': (next: DrillDownConfig.Type) => void;
}): React.JSX.Element {
  const sortRule = config.sort?.[0] ?? null;
  const direction = sortRule?.direction ?? 'asc';
  const availableProperties = discovery?.availableProperties ?? [];
  const options = [
    ...SORT_OPTIONS,
    ...availableProperties.map((property) => { return { 'key': property.name, 'label': Humanize.label(property.name) }; })
  ];
  const currentKey = sortRule?.property ?? GROUP_COUNT_KEY;

  function handleKeyChange(key: string): void {
    onChange(replaceSort(config, key, direction));
  }

  function toggleDirection(): void {
    if (sortRule === null) {
      return;
    }
    onChange(replaceSort(config, sortRule.property, direction === 'asc' ? 'desc' : 'asc'));
  }

  return (
    <div className='space-y-1.5'>
      <div className='flex items-center gap-1.5'>
        <Select onValueChange={handleKeyChange} value={currentKey}>
          <SelectTrigger size='sm' className='w-full type-label'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => { return <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>; })}
          </SelectContent>
        </Select>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={toggleDirection}
          aria-label={direction === 'asc' ? 'Sort ascending — click for descending' : 'Sort descending — click for ascending'}
          className='shrink-0 h-8 px-2 type-label'
          disabled={sortRule === null}
        >
          {direction === 'asc' ? '↑' : '↓'}
        </Button>
      </div>
      <p className='type-hint'>Current sort target: {sortKeyLabel(currentKey)}</p>
    </div>
  );
}

function _ExcludePropertiesControl({
  availableProperties,
  config,
  onChange
}: {
  readonly 'availableProperties': readonly DrilldownPropertyType[];
  readonly 'config': DrillDownConfig.Type;
  readonly 'onChange': (next: DrillDownConfig.Type) => void;
}): React.JSX.Element {
  const options = availableProperties.map((property) => {
    return {
      'label': `${Humanize.label(property.name)} · ${Humanize.label(property.type)}`,
      'value': property.name
    };
  });
  const values = config.excludeProperties ?? [];

  return (
    <MultiSelect
      options={options}
      placeholder='Exclude from auto grouping'
      values={values}
      onChange={(next) => { onChange({ ...config, 'excludeProperties': [...next] }); }}
    />
  );
}

type DrilldownControlsPanelProps = {
  readonly 'disabled'?: boolean;
};

type DrilldownReadoutPanelProps = {
  readonly 'disabled'?: boolean;
};

function _ReadoutStat({ label, value }: { readonly 'label': string; readonly 'value': string; }): React.JSX.Element {
  return (
    <div className='rounded border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1.5 min-w-0'>
      <p className='type-hint truncate'>{label}</p>
      <p className='type-value truncate'>{value}</p>
    </div>
  );
}

export function DrilldownReadoutPanel({ disabled = false }: DrilldownReadoutPanelProps): React.JSX.Element {
  const { drilldownCounters, drilldownRetainedCount, drilldownScope, drilldownStatus, drilldownTree, selectedPocketId } = useAppSelector(
    (s) => {
      return {
        'drilldownCounters': s.drilldownCounters,
        'drilldownRetainedCount': s.drilldownRetainedCount,
        'drilldownScope': s.drilldownScope,
        'drilldownStatus': s.drilldownStatus,
        'drilldownTree': s.drilldownTree,
        'selectedPocketId': s.selectedPocketId
      };
    },
    shallowEqual
  );
  const dispatch = useDispatch();
  const scope = currentScope({ 'drilldownScope': drilldownScope, 'selectedPocketId': selectedPocketId });
  const scopeLabel = drilldownScope === null ? 'No active drilldown' : DrilldownScope.label(scope);
  const recordCount = drilldownTree?.recordCount ?? 0;
  const groupCount = drilldownTree?.grouped?.length ?? 0;
  const counterCount = drilldownCounters?.totalCount ?? 0;
  const retainedLabel = drilldownRetainedCount !== null ? `${drilldownRetainedCount.toLocaleString()} retained` : 'No retention data';

  function resetDrilldown(): void {
    if (disabled) { return; }
    dispatch({ 'queryId': `dd-reset-${Date.now()}`, 'type': 'RESET_DRILLDOWN' });
  }

  return (
    <div className='min-w-0 max-w-full space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5'>
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <p className='type-section'>Current drilldown</p>
          <p className='type-hint truncate'>{scopeLabel}</p>
        </div>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='h-8 shrink-0'
          disabled={disabled}
          onClick={resetDrilldown}
        >
          Reset
        </Button>
      </div>
      {drilldownStatus.status === 'loading' ? (
        <p className='type-hint'>Updating drilldown…</p>
      ) : drilldownTree !== null ? (
        <div className='grid grid-cols-2 gap-2'>
          <_ReadoutStat label='Records' value={recordCount.toLocaleString()} />
          <_ReadoutStat label='Groups' value={groupCount.toLocaleString()} />
          <_ReadoutStat label='Scope' value={scopeLabel} />
          <_ReadoutStat label='Retained' value={retainedLabel} />
        </div>
      ) : (
        <p className='type-hint'>Load data to populate the current drilldown readout.</p>
      )}
      {counterCount > 0 && (
        <p className='type-hint'>{counterCount.toLocaleString()} total records in scope</p>
      )}
    </div>
  );
}

type DrilldownFiltersPanelProps = {
  readonly 'disabled'?: boolean;
};

export function DrilldownFiltersPanel({ disabled = false }: DrilldownFiltersPanelProps): React.JSX.Element {
  const dispatch = useDispatch();
  const { drilldownConfig, drilldownDiscovery, drilldownScope, drilldownStatus, groupBy, pockets, recordCount, selectedPocketId } = useAppSelector(
    (s) => { return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownDiscovery': s.drilldownDiscovery,
      'drilldownScope': s.drilldownScope,
      'drilldownStatus': s.drilldownStatus,
      'groupBy': s.groupBy,
      'pockets': s.pockets,
      'recordCount': s.recordCount,
      'selectedPocketId': s.selectedPocketId
    }; },
    shallowEqual
  );
  const autoRunSignatureRef = React.useRef<string | null>(null);

  const scope = currentScope({ 'drilldownScope': drilldownScope, 'selectedPocketId': selectedPocketId });
  const discovery = drilldownDiscovery;
  const availableProperties = discovery?.availableProperties ?? [];
  const selectedGrouping = currentGroupBy(discovery, groupBy, drilldownConfig);
  const filterableProperties = availableProperties.filter((property) => {
    return (property.valueOptions?.length ?? 0) > 0;
  });
  const pocketRows = React.useMemo(() => { const result = Array.from(pockets.values());
    return result; }, [pockets]);
  const pocketFieldMap = React.useMemo<SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType>>(() => {
    return {
      'country': (p) => { const result = p.country;
        return result; },
      'device': (p) => { const result = p.device;
        return result; },
      'geo': (p) => { const result = GeoFilter.resolutionOf(p);
        return result; },
      'source': (p) => { const result = p.source;
        return result; },
      'tier': (p) => { const result = p.tier;
        return result; }
    };
  }, []);
  const filterState: SharedDataFilterCombinedType = {
    ...DrilldownScope.sharedFilter(drilldownScope),
    'tier': DrilldownScope.tierSelection(drilldownScope)
  };

  function runDrilldown(nextConfig: DrillDownConfig.Type, nextGroupBy = selectedGrouping): void {
    if (disabled) { return; }
    if (scope === null) {
      return;
    }
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(nextGroupBy, nextConfig),
      'queryId': `dd-controls-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }

  React.useEffect(() => {
    if (disabled) { return; }
    if (recordCount <= 0) {
      autoRunSignatureRef.current = null;
      return;
    }
    if (drilldownStatus.status === 'loading' || scope === null) {
      return;
    }
    const signature = `${recordCount}:${DrilldownScope.signature(scope)}`;
    const hasCurrentDiscovery = discovery !== null;
    if (autoRunSignatureRef.current === signature && hasCurrentDiscovery) {
      return;
    }
    autoRunSignatureRef.current = signature;
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(selectedGrouping, drilldownConfig),
      'queryId': `dd-auto-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }, [dispatch, discovery, drilldownConfig, drilldownStatus.status, recordCount, scope, selectedGrouping]);

  function handleTypeChange(nextConfig: DrillDownConfig.Type): void {
    if (disabled) { return; }
    runDrilldown(nextConfig);
  }

  function handleScopeCommit(dimension: SharedDataFilterDimensionType, proposed: SharedDataFilterCombinedType): void {
    if (disabled) { return; }
    const resolved = DrilldownScope.resolveFilterState(pocketRows, pocketFieldMap, proposed, dimension);
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(selectedGrouping, drilldownConfig),
      'queryId': `dd-filter-${Date.now()}`,
      'scope': DrilldownScope.fromFilterState(resolved),
      'type': 'RUN_DRILLDOWN'
    });
  }

  const configurePanel = (
    <div className='min-w-0 max-w-full space-y-4 overflow-hidden'>
      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Scope filters</h3>
          <span className='type-hint'>{pocketRows.length.toLocaleString()} pockets</span>
        </div>
        {pocketRows.length === 0 ? (
          <p className='type-hint'>Load data to filter the drilldown scope.</p>
        ) : (
          <div className='grid gap-2'>
            {SCOPE_DIMENSIONS.map((dimension) => {
              return (
                <div key={dimension} className='space-y-1.5'>
                  <Label className='type-label'>{DIMENSION_LABEL[dimension]}</Label>
                  {dimension === 'tier'
                    ? <_ScopeTierControl filterState={filterState} commit={handleScopeCommit} fieldMap={pocketFieldMap} rows={pocketRows} />
                    : <_ScopeOpenFilterControl filterState={filterState} commit={handleScopeCommit} dimension={dimension} fieldMap={pocketFieldMap} rows={pocketRows} />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Exact-value filters</h3>
          <span className='type-hint'>Drill by discovered values</span>
        </div>
        {filterableProperties.length === 0 ? (
          <p className='type-hint'>No exact-value filters are available yet.</p>
        ) : (
          <div className='grid gap-2'>
            {filterableProperties.map((property: DrilldownPropertyType) => { return <_FilterRow key={property.name} config={drilldownConfig} onChange={handleTypeChange} property={property} />; })}
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className={disabled ? 'min-w-0 max-w-full overflow-hidden space-y-3 pointer-events-none opacity-60' : 'min-w-0 max-w-full overflow-hidden space-y-3'}>
      {configurePanel}
    </div>
  );
}

export function DrilldownControlsPanel({ disabled = false }: DrilldownControlsPanelProps): React.JSX.Element {
  const dispatch = useDispatch();
  const { drilldownConfig, drilldownDiscovery, drilldownScope, drilldownStatus, groupBy, recordCount, selectedPocketId } = useAppSelector(
    (s) => { return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownDiscovery': s.drilldownDiscovery,
      'drilldownScope': s.drilldownScope,
      'drilldownStatus': s.drilldownStatus,
      'groupBy': s.groupBy,
      'recordCount': s.recordCount,
      'selectedPocketId': s.selectedPocketId
    }; },
    shallowEqual
  );
  const autoRunSignatureRef = React.useRef<string | null>(null);

  const scope = currentScope({ 'drilldownScope': drilldownScope, 'selectedPocketId': selectedPocketId });
  const discovery = drilldownDiscovery;
  const availableProperties = discovery?.availableProperties ?? [];
  const recommendedGrouping = discovery?.recommendedGrouping ?? [];
  const selectedGrouping = currentGroupBy(discovery, groupBy, drilldownConfig);
  const selectedSet = new Set(selectedGrouping);

  React.useEffect(() => {
    if (disabled) { return; }
    if (recordCount <= 0) {
      autoRunSignatureRef.current = null;
      return;
    }
    if (drilldownStatus.status === 'loading' || scope === null) {
      return;
    }
    const signature = `${recordCount}:${DrilldownScope.signature(scope)}`;
    const hasCurrentDiscovery = discovery !== null;
    if (autoRunSignatureRef.current === signature && hasCurrentDiscovery) {
      return;
    }
    autoRunSignatureRef.current = signature;
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(selectedGrouping, drilldownConfig),
      'queryId': `dd-auto-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }, [dispatch, discovery, drilldownConfig, drilldownStatus.status, recordCount, scope, selectedGrouping]);

  function useRecommendedGrouping(): void {
    if (disabled) { return; }
    if (recommendedGrouping.length === 0) {
      return;
    }
    dispatch({ 'groupBy': [...recommendedGrouping], 'queryId': `dd-group-${Date.now()}`, 'type': 'SET_GROUP_BY' });
  }

  function resetDrilldown(): void {
    if (disabled) { return; }
    dispatch({ 'queryId': `dd-reset-${Date.now()}`, 'type': 'RESET_DRILLDOWN' });
  }

  function handleToggle(property: string, enabled: boolean): void {
    if (disabled) { return; }
    const nextGroupBy = enabled
      ? [...selectedGrouping, property]
      : selectedGrouping.filter((name) => { return name !== property; });
    dispatch({ 'groupBy': nextGroupBy, 'queryId': `dd-group-${Date.now()}`, 'type': 'SET_GROUP_BY' });
  }

  function handleMove(property: string, direction: -1 | 1): void {
    if (disabled) { return; }
    const index = selectedGrouping.indexOf(property);
    if (index < 0) {
      return;
    }
    const nextGroupBy = moveItem(selectedGrouping, index, direction);
    dispatch({ 'groupBy': nextGroupBy, 'queryId': `dd-group-${Date.now()}`, 'type': 'SET_GROUP_BY' });
  }

  const orderedProperties = [...sortByDiscovery(recommendedGrouping, availableProperties)].sort((a: DrilldownPropertyType, b: DrilldownPropertyType) => {
    const activeDelta = Number(selectedSet.has(b.name)) - Number(selectedSet.has(a.name));
    if (activeDelta !== 0) {
      return activeDelta;
    }
    const orderDelta = propertyOrderIndex(selectedGrouping, a.name) - propertyOrderIndex(selectedGrouping, b.name);
    if (orderDelta !== 0) {
      return orderDelta;
    }
    return a.name.localeCompare(b.name);
  });

  const configurePanel = (
    <div className='min-w-0 max-w-full space-y-4 overflow-hidden'>
      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Active groups</h3>
          <span className='type-hint'>{discovery === null ? 'Waiting for data' : `${availableProperties.length.toLocaleString()} fields`}</span>
        </div>
        <div className='flex min-w-0 max-w-full flex-wrap gap-1.5 overflow-hidden'>
          <Badge variant='outline' className='type-value max-w-full truncate'>{availableProperties.length.toLocaleString()} fields</Badge>
          {recommendedGrouping.length > 0 && <Badge variant='outline' className='type-value max-w-full truncate'>{recommendedGrouping.length.toLocaleString()} recommended groups</Badge>}
          {selectedGrouping.length > 0 && <Badge variant='outline' className='type-value max-w-full truncate'>{selectedGrouping.length.toLocaleString()} active groups</Badge>}
        </div>
        {recommendedGrouping.length > 0 && (
          <div className='grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2'>
            <span className='type-hint shrink-0'>Recommended</span>
            <span className='type-value min-w-0 truncate'>{recommendedGrouping.map((name) => { const result = Humanize.label(name);
              return result; }).join(' > ')}</span>
            <HelpTooltip content='Use recommended grouping'>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='h-8 px-2 shrink-0'
                onClick={useRecommendedGrouping}
                aria-label='Use recommended grouping'
              >
                Use
              </Button>
            </HelpTooltip>
          </div>
        )}
      </section>

      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Grouping fields</h3>
          <span className='type-hint'>{selectedGrouping.length.toLocaleString()} selected</span>
        </div>
        <div className='space-y-1.5'>
          {orderedProperties.map((property) => {
            const enabled = selectedSet.has(property.name);
            const index = selectedGrouping.indexOf(property.name);
            return (
              <_PropertyRow
                key={property.name}
                config={drilldownConfig}
                enabled={enabled}
                index={index === -1 ? null : index}
                onMove={handleMove}
                onToggle={handleToggle}
                property={property}
                selectedCount={selectedGrouping.length}
              />
            );
          })}
        </div>
      </section>
    </div>
  );

  return (
    <div className={disabled ? 'min-w-0 max-w-full overflow-hidden space-y-3 pointer-events-none opacity-60' : 'min-w-0 max-w-full overflow-hidden space-y-3'}>
      {configurePanel}
    </div>
  );
}

export function DrilldownConfigPanel({ disabled = false }: DrilldownControlsPanelProps): React.JSX.Element {
  const dispatch = useDispatch();
  const { drilldownConfig, drilldownDiscovery, groupBy, pockets } = useAppSelector(
    (s) => { return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownDiscovery': s.drilldownDiscovery,
      'groupBy': s.groupBy,
      'pockets': s.pockets
    }; },
    shallowEqual
  );

  const availableProperties = drilldownDiscovery?.availableProperties ?? [];
  const propertyCounts = PropertyCounts.get(availableProperties);
  const selectedGrouping = currentGroupBy(drilldownDiscovery, groupBy, drilldownConfig);
  const pocketRows = React.useMemo(() => { const result = Array.from(pockets.values());
    return result; }, [pockets]);
  const pocketFieldMap = React.useMemo<SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType>>(() => {
    return {
      'country': (p) => { const result = p.country;
        return result; },
      'device': (p) => { const result = p.device;
        return result; },
      'geo': (p) => { const result = GeoFilter.resolutionOf(p);
        return result; },
      'source': (p) => { const result = p.source;
        return result; },
      'tier': (p) => { const result = p.tier;
        return result; }
    };
  }, []);

  function handleTypeChange(nextConfig: DrillDownConfig.Type): void {
    if (disabled) { return; }
    const queryId = `dd-config-${Date.now()}`;
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(selectedGrouping, nextConfig),
      'queryId': queryId,
      'scope': drilldownDiscovery !== null && pocketRows.length > 0 ? currentScope({ 'drilldownScope': DrilldownScope.all(), 'selectedPocketId': null }) : DrilldownScope.all(),
      'type': 'RUN_DRILLDOWN'
    });
  }

  const configurePanel = (
    <div className='min-w-0 max-w-full space-y-4 overflow-hidden'>
      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Type controls</h3>
          <span className='type-hint'>Shape discovered values</span>
        </div>
        <_TypeControls config={drilldownConfig} propertyCounts={propertyCounts} onChange={handleTypeChange} />
      </section>

      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Sort order</h3>
          <span className='type-hint'>Group results</span>
        </div>
        <_SortControl config={drilldownConfig} discovery={drilldownDiscovery} onChange={handleTypeChange} />
      </section>

      <section className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='type-section'>Auto-group exclusions</h3>
          <span className='type-hint'>Hide fields from discovery</span>
        </div>
        <_ExcludePropertiesControl config={drilldownConfig} availableProperties={availableProperties} onChange={handleTypeChange} />
      </section>
    </div>
  );

  return (
    <div className={disabled ? 'min-w-0 max-w-full overflow-hidden space-y-3 pointer-events-none opacity-60' : 'min-w-0 max-w-full overflow-hidden space-y-3'}>
      {configurePanel}
    </div>
  );
}
