import { AnomalyPanel } from './panels/AnomalyPanel.js';
import { AskPanel } from './panels/AskPanel.js';
import { DataGapPanel } from './panels/DataGapPanel.js';
import { DaypartScrubber } from './panels/DaypartScrubber.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { ExperimentsPanel } from './panels/ExperimentsPanel.js';
import { LeftPanel } from './panels/LeftPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { TimelinePanel } from './panels/TimelinePanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { TripsToggle } from './panels/TripsToggle.js';
import { MachineProvider } from './react/MachineProvider.js';
import { useAppState } from './react/useAppState.js';
import { useDispatch } from './react/useDispatch.js';
import { MainStage } from './stage/MainStage.js';

type BottomTabType = 'anomalies' | 'data-gaps' | 'drilldown' | 'experiments' | 'insights' | 'pockets' | 'rejects';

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
        <aside className='col-start-1 row-start-1 overflow-hidden border-r border-[var(--border)] flex flex-col'>
          <LeftPanel />
        </aside>
        <section className='col-start-2 row-start-1 relative overflow-hidden'>
          <MainStage />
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
