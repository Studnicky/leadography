import { RotateCcwIcon } from 'lucide-react';
import * as React from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { Protocol } from '../worker/protocol.js';

import { CanonicalDateField } from '../../interfaces/CanonicalDateField.js';
import { CanonicalDate } from '../../time/CanonicalDate.js';
import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { DualSlider } from '../ui/DualSlider.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';

type DateFilterRuleType = Extract<NonNullable<DrillDownConfig.Type['filter']>[number], { 'type': 'date' }>;

class DateWindowLabel {
  static format(ms: number): string {
    const iso = CanonicalDate.isoFromEpochMs(ms);
    return iso === null ? '' : iso.slice(0, 10);
  }
}

class DateRange {
  static boundsMs(property: Protocol.DrilldownPropertyType): { 'end': number; 'start': number } | null {
    const bounds = property.bounds;
    if (bounds?.type !== 'date') {
      return null;
    }
    const start = bounds.min;
    const end = bounds.max;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      return null;
    }
    return { 'end': end, 'start': start };
  }

  static currentFilter(config: DrillDownConfig.Type, property: string): DateFilterRuleType | null {
    const filter = config.filter?.find((candidate): candidate is DateFilterRuleType => {
      return candidate.type === 'date' && candidate.property === property;
    });
    return filter ?? null;
  }

  static currentValue(config: DrillDownConfig.Type, property: Protocol.DrilldownPropertyType): [number, number] | null {
    const bounds = DateRange.boundsMs(property);
    if (bounds === null) {
      return null;
    }
    const filter = DateRange.currentFilter(config, property.name);
    const start = filter?.min === undefined ? bounds.start : filter.min;
    const end = filter?.max === undefined ? bounds.end : filter.max;
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return [bounds.start, bounds.end];
    }
    return [Math.max(bounds.start, start), Math.min(bounds.end, end)];
  }

  static defaultProperty(properties: readonly Protocol.DrilldownPropertyType[], config: DrillDownConfig.Type): Protocol.DrilldownPropertyType | null {
    const active = config.filter?.find((candidate): candidate is DateFilterRuleType => { return candidate.type === 'date'; })?.property ?? null;
    const match = properties.find((property) => { return property.name === active; });
    return match ?? properties[0] ?? null;
  }
}

function loadedDateProperty(bounds: { 'end': number | null; 'start': number | null } | null): Protocol.DrilldownPropertyType | null {
  if (bounds === null || bounds.start === null || bounds.end === null) {
    return null;
  }
  return {
    'bounds': {
      'max': bounds.end,
      'min': bounds.start,
      'type': 'date'
    },
    'cardinality': 0,
    'coverage': 1,
    'name': CanonicalDateField.primary,
    'nullCount': 0,
    'type': 'date'
  };
}

export function DateRangeScrubber({ 'disabled': appLocked }: { readonly 'disabled'?: boolean }): React.JSX.Element {
  const appLockedFinal = appLocked === true;
  const { drilldownConfig, drilldownDiscovery, drilldownStatus, loadedDateWindow } = useAppSelector(
    (s) => { return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownDiscovery': s.drilldownDiscovery,
      'drilldownStatus': s.drilldownStatus,
      'loadedDateWindow': s.loadedDateWindow
    }; },
    shallowEqual
  );
  const dispatch = useDispatch();
  const dateProperties = (drilldownDiscovery?.availableProperties ?? []).filter((property) => {
    return property.type === 'date' && DateRange.boundsMs(property) !== null && CanonicalDateField.resolve(property.name) !== null;
  });
  const fallbackDateProperty = loadedDateProperty(loadedDateWindow);
  const activeProperty = DateRange.defaultProperty(
    dateProperties.length > 0
      ? dateProperties
      : fallbackDateProperty === null
        ? []
        : [fallbackDateProperty],
    drilldownConfig
  );
  const sliderValue = activeProperty === null ? null : DateRange.currentValue(drilldownConfig, activeProperty);
  const [localValue, setLocalValue] = React.useState<[number, number] | null>(sliderValue);
  const disabled = appLockedFinal || activeProperty === null || sliderValue === null || drilldownStatus.status === 'loading';

  React.useEffect(() => {
    setLocalValue((current) => {
      if (sliderValue === null) { return null; }
      if (current !== null && current[0] === sliderValue[0] && current[1] === sliderValue[1]) { return current; }
      return sliderValue;
    });
  }, [sliderValue?.[0], sliderValue?.[1]]);

  if (activeProperty === null || sliderValue === null || localValue === null) {
    return (
      <MapOverlayControl embedded className='w-full min-w-0'>
        <span className='type-value min-w-0 truncate text-[var(--foreground-muted)]'>No discovered date range.</span>
      </MapOverlayControl>
    );
  }
  const currentProperty = activeProperty;
  const currentValue = localValue;

  function commitRange(next: readonly number[]): void {
    const start = next[0] ?? currentValue[0];
    const end = next[1] ?? currentValue[1];
    dispatch({
      'end': end,
      'property': currentProperty.name,
      'queryId': `dd-date-${Date.now()}`,
      'start': start,
      'type': 'SET_DRILLDOWN_DATE_RANGE'
    });
  }

  function resetRange(): void {
    dispatch({
      'end': null,
      'property': currentProperty.name,
      'queryId': `dd-date-reset-${Date.now()}`,
      'start': null,
      'type': 'SET_DRILLDOWN_DATE_RANGE'
    });
  }

  return (
    <MapOverlayControl embedded className='w-full min-w-[18rem] gap-3'>
      <span className='type-label'>Date range</span>
      <span className='type-value min-w-[76px] shrink-0'>{DateWindowLabel.format(currentValue[0])}</span>
      <DualSlider
        className='min-w-[120px] flex-1'
        disabled={disabled}
        max={DateRange.boundsMs(currentProperty)?.end ?? currentValue[1]}
        min={DateRange.boundsMs(currentProperty)?.start ?? currentValue[0]}
        step={86_400_000}
        value={currentValue}
        thumbLabels={['Date range start', 'Date range end']}
        onValueChange={(next) => { setLocalValue([next[0] ?? currentValue[0], next[1] ?? currentValue[1]]); }}
        onValueCommit={commitRange}
      />
      <span className='type-value min-w-[76px] shrink-0'>{DateWindowLabel.format(currentValue[1])}</span>
      <HelpTooltip content='Reset date range'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='h-7 w-7 p-0'
          onClick={resetRange}
          aria-label='Reset date range'
        >
          <RotateCcwIcon className='h-3.5 w-3.5' />
        </Button>
      </HelpTooltip>
    </MapOverlayControl>
  );
}
