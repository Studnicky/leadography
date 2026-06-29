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
    <main>
      <ToastHost />
      <aside>
        <StageStatus />
        <UploadPanel />
        <SourceConfirmPanel />
        <SchemaMappingPanel />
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
          <button type='button' onClick={() => { const result = setBottomTab('anomalies'); return result; }}>Anomalies</button>
          <button type='button' onClick={() => { const result = setBottomTab('experiments'); return result; }}>Experiments</button>
        </nav>
        {bottomTab === 'drilldown' && <DrilldownPanel />}
        {bottomTab === 'rejects' && <RejectPanel />}
        {bottomTab === 'data-gaps' && <DataGapPanel />}
        {bottomTab === 'anomalies' && <AnomalyPanel />}
        {bottomTab === 'experiments' && <ExperimentsPanel />}
      </footer>
    </main>
  );
}
