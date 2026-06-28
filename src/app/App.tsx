import { useState } from 'react';

import { LeadoMap } from './map/LeadoMap.js';
import { AskPanel } from './panels/AskPanel.js';
import { DataControlsPanel } from './panels/DataControlsPanel.js';
import { DataGapPanel } from './panels/DataGapPanel.js';
import { DaypartScrubber } from './panels/DaypartScrubber.js';
import { DemoDataPanel } from './panels/DemoDataPanel.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { LlmSettingsPanel } from './panels/LlmSettingsPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { SourceConfirmPanel } from './panels/SourceConfirmPanel.js';
import { StageStatus } from './panels/StageStatus.js';
import { TimelinePanel } from './panels/TimelinePanel.js';
import { TripsToggle } from './panels/TripsToggle.js';
import { TuningPanel } from './panels/TuningPanel.js';
import { UploadPanel } from './panels/UploadPanel.js';
import { MachineProvider } from './react/MachineProvider.js';

type BottomTabType = 'data-gaps' | 'drilldown' | 'rejects';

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
    <main>
      <aside>
        <StageStatus />
        <UploadPanel />
        <SourceConfirmPanel />
        <DemoDataPanel />
        <TuningPanel />
        <DataControlsPanel />
        <LlmSettingsPanel />
      </aside>
      <section>
        <LeadoMap />
        <DaypartScrubber />
        <TripsToggle />
        <TimelinePanel />
      </section>
      <aside>
        <MyrmPanel />
        <PocketsPanel />
        <AskPanel />
      </aside>
      <footer>
        <nav>
          <button type='button' onClick={() => { const result = setBottomTab('drilldown'); return result; }}>Drilldown</button>
          <button type='button' onClick={() => { const result = setBottomTab('rejects'); return result; }}>Rejects</button>
          <button type='button' onClick={() => { const result = setBottomTab('data-gaps'); return result; }}>Data Gaps</button>
        </nav>
        {bottomTab === 'drilldown' && <DrilldownPanel />}
        {bottomTab === 'rejects' && <RejectPanel />}
        {bottomTab === 'data-gaps' && <DataGapPanel />}
      </footer>
    </main>
  );
}
