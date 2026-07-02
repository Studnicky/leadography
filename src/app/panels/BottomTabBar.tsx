/**
 * BottomTabBar — the app's bottom-drawer navigation.
 *
 * Six readout tabs (Pockets/Insights/Drilldown/Rejects/Data Gaps/Anomalies)
 * share one real Radix `Tabs` group with full ARIA tab semantics
 * (`role=tablist`/`tab`/`aria-selected`/`aria-controls`, arrow-key
 * navigation) — the same pattern `MyrmPanel.tsx`'s Chat/Config/Reasoning
 * tabs already use correctly.
 *
 * Experiments is deliberately NOT part of that tab group: it's the app's one
 * action-producing surface (run a test → get a recommendation), not a
 * passive readout a user can skip like the other six, so it gets its own
 * elevated "Run Experiment" trigger outside the tablist instead of being a
 * same-weight 7th tab. `SET_BOTTOM_TAB`'s `'experiments'` value keeps
 * working exactly as before — Myrm's `set-bottom-tab` capability and any
 * persisted `bottomTab` state still dispatch/read it unchanged; this is a
 * rendering/placement change only, not an FSM contract change.
 *
 * @module
 */

import type React from 'react';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { AnomalyPanel } from './AnomalyPanel.js';
import { AskPanel } from './AskPanel.js';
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
const TAB_TRIGGER_CLASS = 'type-section px-4 py-2 h-full rounded-none hover:text-[var(--foreground)]! border-b-2 border-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-[var(--primary)] data-[state=active]:text-[var(--primary)]!';

const TAB_CONTENT_CLASS = 'h-full m-0';

export function BottomTabBar(): React.JSX.Element {
  const { bottomTab, experimentPending, experimentResult } = useAppSelector(
    (s) => {return {
      'bottomTab': s.ui.bottomTab,
      'experimentPending': s.experimentPending,
      'experimentResult': s.experimentResult
    };},
    shallowEqual
  );
  const dispatch = useDispatch();

  const isExperiments = bottomTab === 'experiments';
  // Experiments isn't part of this tab group, so '' (matching no
  // TabsTrigger's value) leaves no trigger highlighted while it's the
  // active view — the elevated button's own state covers that. Tabs stays
  // controlled at all times; this avoids ever passing value={undefined}.
  const tabsValue = isExperiments ? '' : bottomTab;

  const handleReadoutChange = (value: string): void => {
    if (ReadoutTab.isValue(value)) {
      dispatch({ 'tab': value, 'type': 'SET_BOTTOM_TAB' });
    }
  };

  const openExperiments = (): void => {
    dispatch({ 'tab': 'experiments', 'type': 'SET_BOTTOM_TAB' });
  };

  return (
    <Tabs value={tabsValue} onValueChange={handleReadoutChange} className='flex flex-col flex-1 overflow-hidden gap-0'>
      <nav className='flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] pr-2 shrink-0 h-9'>
        <TabsList className='h-full rounded-none bg-transparent p-0 justify-start gap-0'>
          {ReadoutTab.ORDERED.map((tab) => {return (
            <TabsTrigger key={tab.value} value={tab.value} className={TAB_TRIGGER_CLASS}>
              {tab.label}
            </TabsTrigger>
          );})}
        </TabsList>
        <Button
          type='button'
          size='sm'
          variant={isExperiments ? 'default' : 'outline'}
          onClick={openExperiments}
          aria-label='Run Experiment — holdout tests, creative correlation, landing-page comparisons'
          className='gap-1.5'
        >
          Run Experiment
          {experimentPending !== null && (
            <Badge aria-label='An experiment is running' className='text-[9px] px-1 py-0 leading-none' variant='outline'>…</Badge>
          )}
          {experimentPending === null && experimentResult !== null && !isExperiments && (
            <Badge aria-label='A past experiment result is available' className='text-[9px] px-1 py-0 leading-none' variant='outline'>•</Badge>
          )}
        </Button>
      </nav>
      <div className='flex-1 overflow-y-auto p-0'>
        <TabsContent className={TAB_CONTENT_CLASS} value='pockets'><PocketsPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='insights'><AskPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='drilldown'><DrilldownPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='rejects'><RejectPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='data-gaps'><DataGapPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='anomalies'><AnomalyPanel /></TabsContent>
        <TabsContent className={TAB_CONTENT_CLASS} value='tuning'><TuningPanel /></TabsContent>
        {isExperiments && <ExperimentsPanel />}
      </div>
    </Tabs>
  );
}
