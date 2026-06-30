import { useState } from 'react';

import { LeadoMap } from './map/LeadoMap.js';
import { AnomalyPanel } from './panels/AnomalyPanel.js';
import { AskPanel } from './panels/AskPanel.js';
import { DataControlsPanel } from './panels/DataControlsPanel.js';
import { DataGapPanel } from './panels/DataGapPanel.js';
import { DaypartScrubber } from './panels/DaypartScrubber.js';
import { DemoDataPanel } from './panels/DemoDataPanel.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { ExperimentsPanel } from './panels/ExperimentsPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { SchemaMappingPanel } from './panels/SchemaMappingPanel.js';
import { SourceConfirmPanel } from './panels/SourceConfirmPanel.js';
import { StageStatus } from './panels/StageStatus.js';
import { TimelinePanel } from './panels/TimelinePanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { TripsToggle } from './panels/TripsToggle.js';
import { TuningPanel } from './panels/TuningPanel.js';
import { UploadPanel } from './panels/UploadPanel.js';
import { MachineProvider } from './react/MachineProvider.js';
import { useAppState } from './react/useAppState.js';
import { useDispatch } from './react/useDispatch.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible.js';

type BottomTabType = 'anomalies' | 'data-gaps' | 'drilldown' | 'experiments' | 'insights' | 'pockets' | 'rejects';

type AccordionSectionPropsType = {
  'children': React.ReactNode;
  'defaultOpen'?: boolean;
  'label': string;
};

function _AccordionSection({ children, defaultOpen = false, label }: AccordionSectionPropsType): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className='border-b border-[var(--border-subtle)]'>
      <CollapsibleTrigger className='w-full flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-raised)]'>
        {label}
        <span className='text-[var(--foreground-faint)]'>{open ? '−' : '+'}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function App(): React.JSX.Element {
  return (
    <MachineProvider>
      <AppShell />
    </MachineProvider>
  );
}

function AppShell(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const bottomTab: BottomTabType = state.ui.bottomTab;
  return (
    <>
      <ToastHost />
      <main className='grid grid-cols-[260px_1fr_300px] grid-rows-[1fr_35vh] h-dvh overflow-hidden bg-[var(--background)]'>
        <aside className='col-start-1 row-start-1 overflow-y-auto border-r border-[var(--border)] flex flex-col gap-0'>
          <StageStatus />
          <_AccordionSection label='Upload' defaultOpen={true}>
            <UploadPanel />
          </_AccordionSection>
          <_AccordionSection label='Sources'>
            <SourceConfirmPanel />
            <SchemaMappingPanel />
          </_AccordionSection>
          <_AccordionSection label='Demo Data' defaultOpen={true}>
            <DemoDataPanel />
          </_AccordionSection>
          <_AccordionSection label='Tuning'>
            <TuningPanel />
          </_AccordionSection>
          <_AccordionSection label='Data Controls'>
            <DataControlsPanel />
          </_AccordionSection>
        </aside>
        <section className='col-start-2 row-start-1 relative overflow-hidden'>
          <LeadoMap />
          <DaypartScrubber />
          <TripsToggle />
          <TimelinePanel />
        </section>
        <aside className='col-start-3 row-start-1 overflow-hidden border-l border-[var(--border)] flex flex-col'>
          <MyrmPanel />
        </aside>
        <footer className='col-span-3 row-start-2 border-t border-[var(--border)] flex flex-col overflow-hidden'>
          <nav className='flex gap-0 border-b border-[var(--border)] bg-[var(--surface)]'>
            <button
              type='button'
              data-active={bottomTab === 'pockets'}
              onClick={() => { dispatch({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Pockets</button>
            <button
              type='button'
              data-active={bottomTab === 'insights'}
              onClick={() => { dispatch({ 'tab': 'insights', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Insights</button>
            <button
              type='button'
              data-active={bottomTab === 'drilldown'}
              onClick={() => { dispatch({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Drilldown</button>
            <button
              type='button'
              data-active={bottomTab === 'rejects'}
              onClick={() => { dispatch({ 'tab': 'rejects', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Rejects</button>
            <button
              type='button'
              data-active={bottomTab === 'data-gaps'}
              onClick={() => { dispatch({ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Data Gaps</button>
            <button
              type='button'
              data-active={bottomTab === 'anomalies'}
              onClick={() => { dispatch({ 'tab': 'anomalies', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Anomalies</button>
            <button
              type='button'
              data-active={bottomTab === 'experiments'}
              onClick={() => { dispatch({ 'tab': 'experiments', 'type': 'SET_BOTTOM_TAB' }); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Experiments</button>
          </nav>
          <div className='flex-1 overflow-y-auto p-0'>
            {bottomTab === 'pockets' && <PocketsPanel />}
            {bottomTab === 'insights' && <AskPanel />}
            {bottomTab === 'drilldown' && <DrilldownPanel />}
            {bottomTab === 'rejects' && <RejectPanel />}
            {bottomTab === 'data-gaps' && <DataGapPanel />}
            {bottomTab === 'anomalies' && <AnomalyPanel />}
            {bottomTab === 'experiments' && <ExperimentsPanel />}
          </div>
        </footer>
      </main>
    </>
  );
}
