import { BottomTabBar } from './panels/BottomTabBar.js';
import { DaypartScrubber } from './panels/DaypartScrubber.js';
import { LeftPanel } from './panels/LeftPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { TimelinePanel } from './panels/TimelinePanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { TripsToggle } from './panels/TripsToggle.js';
import { MachineProvider } from './react/MachineProvider.js';
import { MainStage } from './stage/MainStage.js';

export function App(): React.JSX.Element {
  return (
    <MachineProvider>
      <AppShell />
    </MachineProvider>
  );
}

function AppShell(): React.JSX.Element {
  return (
    <>
      <ToastHost />
      <main className='grid grid-cols-[minmax(180px,260px)_1fr_minmax(200px,300px)] grid-rows-[1fr_35vh] h-dvh overflow-hidden bg-[var(--background)]'>
        <aside aria-label='Configuration' className='col-start-1 row-start-1 min-w-0 overflow-hidden border-r border-[var(--border)] flex flex-col'>
          <LeftPanel />
        </aside>
        <section className='col-start-2 row-start-1 relative min-w-0 overflow-hidden'>
          <MainStage />
          <DaypartScrubber />
          <TripsToggle />
          <TimelinePanel />
        </section>
        <aside aria-label='Myrm assistant' className='col-start-3 row-start-1 min-w-0 overflow-hidden border-l border-[var(--border)] flex flex-col'>
          <MyrmPanel />
        </aside>
        <footer className='col-span-3 row-start-2 min-w-0 border-t border-[var(--border)] flex flex-col overflow-hidden'>
          <BottomTabBar />
        </footer>
      </main>
    </>
  );
}
