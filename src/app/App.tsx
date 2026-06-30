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
import { LlmSettingsPanel } from './panels/LlmSettingsPanel.js';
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

type BottomTabType = 'anomalies' | 'data-gaps' | 'drilldown' | 'experiments' | 'rejects';

export function App(): React.JSX.Element {
  return (
    <MachineProvider>
      <AppShell />
    </MachineProvider>
  );
}

function AppShell(): React.JSX.Element {
  const [bottomTab, setBottomTab] = useState<BottomTabType>('drilldown');
  return (
    <>
      <ToastHost />
      <main className='grid grid-cols-[260px_1fr_300px] grid-rows-[1fr_35vh] h-dvh overflow-hidden bg-[var(--background)]'>
        <aside className='col-start-1 row-start-1 overflow-y-auto border-r border-[var(--border)] flex flex-col gap-0'>
          <StageStatus />
          <UploadPanel />
          <SourceConfirmPanel />
          <SchemaMappingPanel />
          <DemoDataPanel />
          <TuningPanel />
          <DataControlsPanel />
          <LlmSettingsPanel />
        </aside>
        <section className='col-start-2 row-start-1 relative overflow-hidden'>
          <LeadoMap />
          <DaypartScrubber />
          <TripsToggle />
          <TimelinePanel />
        </section>
        <aside className='col-start-3 row-start-1 overflow-y-auto border-l border-[var(--border)] flex flex-col'>
          <MyrmPanel />
          <PocketsPanel />
          <AskPanel />
        </aside>
        <footer className='col-span-3 row-start-2 border-t border-[var(--border)] flex flex-col overflow-hidden'>
          <nav className='flex gap-0 border-b border-[var(--border)] bg-[var(--surface)]'>
            <button
              type='button'
              data-active={bottomTab === 'drilldown'}
              onClick={() => { setBottomTab('drilldown'); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Drilldown</button>
            <button
              type='button'
              data-active={bottomTab === 'rejects'}
              onClick={() => { setBottomTab('rejects'); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Rejects</button>
            <button
              type='button'
              data-active={bottomTab === 'data-gaps'}
              onClick={() => { setBottomTab('data-gaps'); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Data Gaps</button>
            <button
              type='button'
              data-active={bottomTab === 'anomalies'}
              onClick={() => { setBottomTab('anomalies'); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Anomalies</button>
            <button
              type='button'
              data-active={bottomTab === 'experiments'}
              onClick={() => { setBottomTab('experiments'); }}
              className='px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)] hover:text-[var(--foreground)] border-b-2 border-transparent data-[active=true]:border-[var(--primary)] data-[active=true]:text-[var(--primary)]'
            >Experiments</button>
          </nav>
          <div className='flex-1 overflow-y-auto p-0'>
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
