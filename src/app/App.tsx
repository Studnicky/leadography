import { useState } from 'react';

import { LeadoMap } from './map/LeadoMap.js';
import { AskPanel } from './panels/AskPanel.js';
import { DataControlsPanel } from './panels/DataControlsPanel.js';
import { DemoDataPanel } from './panels/DemoDataPanel.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { LlmSettingsPanel } from './panels/LlmSettingsPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { StageStatus } from './panels/StageStatus.js';
import { TuningPanel } from './panels/TuningPanel.js';
import { UploadPanel } from './panels/UploadPanel.js';
import { MachineProvider } from './react/MachineProvider.js';

type BottomTabType = 'drilldown' | 'rejects';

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
        <DemoDataPanel />
        <TuningPanel />
        <DataControlsPanel />
        <LlmSettingsPanel />
      </aside>
      <section>
        <LeadoMap />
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
        </nav>
        {bottomTab === 'drilldown' && <DrilldownPanel />}
        {bottomTab === 'rejects' && <RejectPanel />}
      </footer>
    </main>
  );
}
