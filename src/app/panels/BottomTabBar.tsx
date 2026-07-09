/**
 * BottomTabBar — the app's bottom-drawer navigation.
 *
 * Bottom drawer tabs share one real Radix `Tabs` group with full ARIA tab
 * semantics (`role=tablist`/`tab`/`aria-selected`/`aria-controls`, arrow-key
 * navigation) — the same pattern `MyrmPanel.tsx`'s Chat/Config/Reasoning
 * tabs already use correctly.
 *
 * @module
 */

import { RefreshCwIcon } from 'lucide-react';
import React from 'react';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { Humanize } from '../vocab/Humanize.js';
import { AnomalyPanel } from './AnomalyPanel.js';
import { AskPanel } from './AskPanel.js';
import { BottomDrawerExportRows } from './BottomDrawerExportRows.js';
import { DataExportButton } from './DataExportButton.js';
import { DataGapPanel } from './DataGapPanel.js';
import { DrilldownPanel } from './DrilldownPanel.js';
import { ExperimentsPanel } from './ExperimentsPanel.js';
import { PocketsPanel } from './PocketsPanel.js';
import { ReadoutTab } from './ReadoutTab.js';
import { RejectPanel } from './RejectPanel.js';
import { TuningPanel } from './TuningPanel.js';

// hover: and data-[state=active]: color overrides carry `!` so they beat
// .type-section's own (unlayered) color rule, which otherwise wins over any
// layered Tailwind utility regardless of specificity or source order.
const TAB_TRIGGER_CLASS = 'type-section min-w-0 overflow-hidden text-ellipsis whitespace-nowrap px-2 sm:px-4 py-2 h-full rounded-none hover:!text-[var(--foreground)] border-b-2 border-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-[var(--primary)] data-[state=active]:!text-[var(--primary)]';

const TAB_CONTENT_CLASS = 'h-full m-0';

function filterChip(label: string, value: string | null): React.JSX.Element | null {
  if (value === null || value.length === 0) {
    return null;
  }
  return (
    <span
      className='inline-flex max-w-full items-center rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--foreground-muted)]'
      style={{ 'background': 'rgb(255 255 255 / 0.04)' }}
    >
      <span className='truncate'>
        {label}: {value}
      </span>
    </span>
  );
}

function activeGroupingLabel(groupBy: readonly string[]): string | null {
  if (groupBy.length === 0) {
    return null;
  }
  if (groupBy.length === 1) {
    return Humanize.label(groupBy[0] ?? '');
  }
  return `${groupBy.slice(0, 2).map((name) => { const result = Humanize.label(name);
    return result; }).join(' · ')}${groupBy.length > 2 ? ` +${groupBy.length - 2}` : ''}`;
}

function EnrichmentsPanel(): React.JSX.Element {
  return (
    <div className='grid min-h-full grid-cols-1 divide-y divide-[var(--border)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0'>
      <section className='min-h-0'>
        <AskPanel />
      </section>
      <section className='min-h-0'>
        <ExperimentsPanel />
      </section>
    </div>
  );
}

type BottomTabBarPropsType = {
  readonly 'disabled'?: boolean;
};

export function BottomTabBar({ disabled = false }: BottomTabBarPropsType): React.JSX.Element {
  const { drilldownConfig, drilldownScope, groupBy, tabsValue } = useAppSelector((s) => {
    const tab = s.ui.bottomTab;
    return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'tabsValue': ReadoutTab.isValue(tab) ? tab : 'pockets'
    };
  });
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);
  const exportSpec = useAppSelector((s) => {
    const result = BottomDrawerExportRows.fromState(s, { 'windowedCellIds': windowedCells.cellIds });
    return result;
  });
  const dispatch = useDispatch();
  const sharedFilter = DrilldownScope.sharedFilter(drilldownScope);
  const scopeLabel = drilldownScope === null ? 'All records' : DrilldownScope.label(drilldownScope);
  const groupingLabel = activeGroupingLabel(groupBy);

  const handleReadoutChange = (value: string): void => {
    if (disabled) {
      return;
    }
    if (ReadoutTab.isValue(value)) {
      dispatch({ 'tab': value, 'type': 'SET_BOTTOM_TAB' });
    }
  };

  return (
    <Tabs value={tabsValue} onValueChange={handleReadoutChange} className='flex flex-col flex-1 overflow-hidden gap-0'>
      <div className='min-w-0 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 shrink-0'>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <span className='type-section shrink-0'>Active drilldown</span>
          <span className='max-w-full truncate type-value'>{scopeLabel}</span>
          {groupingLabel !== null && (
            <span
              className='inline-flex max-w-full items-center rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--foreground-muted)]'
              style={{ 'background': 'rgb(255 255 255 / 0.04)' }}
            >
              Grouping: {groupingLabel}
            </span>
          )}
          {filterChip('Country', sharedFilter.country === null ? null : [...sharedFilter.country].join(', '))}
          {filterChip('Device', sharedFilter.device === null ? null : [...sharedFilter.device].join(', '))}
          {filterChip('Geo', sharedFilter.geo === null ? null : [...sharedFilter.geo].join(', '))}
          {filterChip('Source', sharedFilter.source === null ? null : [...sharedFilter.source].join(', '))}
          <div className='ml-auto flex items-center gap-1'>
            <Button
              type='button'
              variant='outline'
              size='compact'
              className='gap-1.5'
              disabled={disabled}
              onClick={() => { dispatch({ 'queryId': `dd-reset-${Date.now()}`, 'type': 'RESET_DRILLDOWN' }); }}
            >
              <RefreshCwIcon className='size-3.5' />
              Reset
            </Button>
            <DataExportButton disabled={disabled} rows={exportSpec.rows} columns={exportSpec.columns} filenameBase={exportSpec.filenameBase} />
          </div>
        </div>
      </div>
      <nav className='flex items-center border-b border-[var(--border)] bg-[var(--surface)] pr-2 shrink-0 h-9'>
        <TabsList className='h-full min-w-0 flex-1 overflow-x-auto rounded-none bg-transparent p-0 justify-start gap-0'>
          {ReadoutTab.ORDERED.map((tab) => {return (
            <TabsTrigger key={tab.value} value={tab.value} className={TAB_TRIGGER_CLASS}>
              {tab.label}
            </TabsTrigger>
          );})}
        </TabsList>
      </nav>
      <div className='flex-1 overflow-y-auto p-0'>
        <TabsContent className={TAB_CONTENT_CLASS} value='pockets'><PocketsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='drilldown'><DrilldownPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='enrichments'><EnrichmentsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='rejects'><RejectPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='data-gaps'><DataGapPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='anomalies'><AnomalyPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='tuning'><TuningPanel /></TabsContent>
      </div>
    </Tabs>
  );
}
