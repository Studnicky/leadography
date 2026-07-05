/**
 * BottomTabBar — the app's bottom-drawer navigation.
 *
 * Bottom drawer tabs share one real Radix `Tabs` group with full ARIA tab
 * semantics (`role=tablist`/`tab`/`aria-selected`/`aria-controls`, arrow-key
 * navigation) — the same pattern `MyrmPanel.tsx`'s Chat/Config/Reasoning
 * tabs already use correctly.
 *
 * `SET_BOTTOM_TAB` with `tab: 'experiments'` — dispatched by Myrm's
 * `set-bottom-tab` capability and by `ExperimentDeepLink`'s "Run holdout
 * test"/"Compare landing pages" CTAs — switches straight to this tab, the
 * same as any other value.
 *
 * @module
 */

import { RefreshCwIcon, Rows3Icon } from 'lucide-react';
import React from 'react';

import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { AnomalyPanel } from './AnomalyPanel.js';
import { AskPanel } from './AskPanel.js';
import { BottomDrawerExportRows } from './BottomDrawerExportRows.js';
import { DataGapPanel } from './DataGapPanel.js';
import { DataExportButton } from './DataExportButton.js';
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

type BottomTabBarPropsType = {
  readonly 'disabled'?: boolean;
};

export function BottomTabBar({ disabled = false }: BottomTabBarPropsType): React.JSX.Element {
  const tabsValue = useAppSelector((s) => { const result = s.ui.bottomTab; return result; });
  const exportSpec = useAppSelector((s) => { const result = BottomDrawerExportRows.fromState(s); return result; });
  const dispatch = useDispatch();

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
      <nav className='flex items-center border-b border-[var(--border)] bg-[var(--surface)] pr-2 shrink-0 h-9'>
        <TabsList className='h-full min-w-0 flex-1 overflow-x-auto rounded-none bg-transparent p-0 justify-start gap-0'>
          {ReadoutTab.ORDERED.map((tab) => {return (
            <TabsTrigger key={tab.value} value={tab.value} className={TAB_TRIGGER_CLASS}>
              {tab.label}
            </TabsTrigger>
          );})}
        </TabsList>
        <div className='ml-auto flex h-full shrink-0 items-center gap-1 border-l border-[var(--border-subtle)] pl-2'>
          <Button
            type='button'
            variant={tabsValue === 'drilldown' ? 'secondary' : 'outline'}
            size='compact'
            className='gap-1.5'
            disabled={disabled}
            onClick={() => { if (disabled) { return; } dispatch({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' }); }}
          >
            <Rows3Icon className='size-3.5' />
            Drilldown
          </Button>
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
      </nav>
      <div className='flex-1 overflow-y-auto p-0'>
        <TabsContent className={TAB_CONTENT_CLASS} value='pockets'><PocketsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='drilldown'><DrilldownPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='insights'><AskPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='rejects'><RejectPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='data-gaps'><DataGapPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='anomalies'><AnomalyPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='experiments'><ExperimentsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='tuning'><TuningPanel /></TabsContent>
      </div>
    </Tabs>
  );
}
