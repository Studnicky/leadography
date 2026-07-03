/**
 * BottomTabBar — the app's bottom-drawer navigation.
 *
 * Seven readout tabs (Pockets/Insights/Drilldown/Rejects/Data Gaps/
 * Anomalies/Tuning) share one real Radix `Tabs` group with full ARIA tab
 * semantics (`role=tablist`/`tab`/`aria-selected`/`aria-controls`, arrow-key
 * navigation) — the same pattern `MyrmPanel.tsx`'s Chat/Config/Reasoning
 * tabs already use correctly.
 *
 * Experiments is not part of that tab group and has no footprint in this
 * component at all: it's the app's one action-producing surface (run a test
 * → get a recommendation), promoted to `ExperimentsLauncher`, a persistent
 * stage-level trigger that opens it as its own modal — a first-class surface
 * with the same weight as the app's other primary regions, not a sub-group
 * of this drawer. `SET_BOTTOM_TAB`'s `'experiments'` value keeps working
 * exactly as before — Myrm's `set-bottom-tab` capability and any persisted
 * `bottomTab` state still dispatch/read it unchanged — but while it's active
 * this drawer keeps rendering `useLastReadoutTab()`'s value underneath, so
 * the tab a user was on before opening Experiments is still there when they
 * close it.
 *
 * @module
 */

import type React from 'react';

import { useDispatch } from '../react/useDispatch.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { AnomalyPanel } from './AnomalyPanel.js';
import { AskPanel } from './AskPanel.js';
import { DataGapPanel } from './DataGapPanel.js';
import { DrilldownPanel } from './DrilldownPanel.js';
import { PocketsPanel } from './PocketsPanel.js';
import { ReadoutTab } from './ReadoutTab.js';
import { RejectPanel } from './RejectPanel.js';
import { TuningPanel } from './TuningPanel.js';
import { useLastReadoutTab } from './useLastReadoutTab.js';

// hover: and data-[state=active]: color overrides carry `!` so they beat
// .type-section's own (unlayered) color rule, which otherwise wins over any
// layered Tailwind utility regardless of specificity or source order.
const TAB_TRIGGER_CLASS = 'type-section px-4 py-2 h-full rounded-none hover:text-[var(--foreground)]! border-b-2 border-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-[var(--primary)] data-[state=active]:text-[var(--primary)]!';

const TAB_CONTENT_CLASS = 'h-full m-0';

export function BottomTabBar(): React.JSX.Element {
  const tabsValue = useLastReadoutTab();
  const dispatch = useDispatch();

  const handleReadoutChange = (value: string): void => {
    if (ReadoutTab.isValue(value)) {
      dispatch({ 'tab': value, 'type': 'SET_BOTTOM_TAB' });
    }
  };

  return (
    <Tabs value={tabsValue} onValueChange={handleReadoutChange} className='flex flex-col flex-1 overflow-hidden gap-0'>
      <nav className='flex items-center border-b border-[var(--border)] bg-[var(--surface)] pr-2 shrink-0 h-9'>
        <TabsList className='h-full rounded-none bg-transparent p-0 justify-start gap-0'>
          {ReadoutTab.ORDERED.map((tab) => {return (
            <TabsTrigger key={tab.value} value={tab.value} className={TAB_TRIGGER_CLASS}>
              {tab.label}
            </TabsTrigger>
          );})}
        </TabsList>
      </nav>
      <div className='flex-1 overflow-y-auto p-0'>
        <TabsContent className={TAB_CONTENT_CLASS} value='pockets'><PocketsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='insights'><AskPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='drilldown'><DrilldownPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='rejects'><RejectPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='data-gaps'><DataGapPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='anomalies'><AnomalyPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='tuning'><TuningPanel /></TabsContent>
      </div>
    </Tabs>
  );
}
