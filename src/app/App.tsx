import { useEffect, useRef } from 'react';

import { DrilldownScope } from './drilldown/DrilldownScope.js';
import { MapBottomBar } from './map/MapBottomBar.js';
import { BottomTabBar } from './panels/BottomTabBar.js';
import { LeftPanel } from './panels/LeftPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { MachineProvider } from './react/MachineProvider.js';
import { shallowEqual } from './react/shallowEqual.js';
import { useAppSelector } from './react/useAppSelector.js';
import { useDispatch } from './react/useDispatch.js';
import { MainStage } from './stage/MainStage.js';

export function App(): React.JSX.Element {
  return (
    <MachineProvider>
      <AppShell />
    </MachineProvider>
  );
}

function AppShell(): React.JSX.Element {
  const mapMode = useAppSelector((s) => { const result = s.mapMode;
    return result; });
  const isGraphMode = mapMode === 'graph';

  return (
    <>
      <DrilldownFilterSync />
      <ToastHost />
      <main className='grid grid-cols-[minmax(180px,260px)_1fr_minmax(200px,300px)] grid-rows-[1fr_35vh] h-dvh overflow-hidden bg-[var(--background)]'>
        <aside aria-label='Configuration' className='col-start-1 row-start-1 min-w-0 overflow-hidden border-r border-[var(--border)] flex flex-col'>
          <LeftPanel />
        </aside>
        <section className='col-start-2 row-start-1 relative min-w-0 overflow-hidden'>
          <MainStage />
          {!isGraphMode && <MapBottomBar />}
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

function DrilldownFilterSync(): React.JSX.Element | null {
  const { drilldownConfig, drilldownScope, groupBy, recordCount, stagePhase } = useAppSelector(
    (s) => { return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'recordCount': s.recordCount,
      'stagePhase': s.stage.phase
    }; },
    shallowEqual
  );
  const dispatch = useDispatch();
  const lastScopeSignature = useRef<string | null>(null);

  useEffect(() => {
    if (recordCount === 0 || stagePhase === 'loading' || stagePhase === 'reifying' || stagePhase === 'embedding') { return; }
    const scope = drilldownScope;
    if (scope === null) { return; }
    const queryConfig = DrilldownScope.configForGrouping(groupBy, drilldownConfig);
    const signature = `${recordCount}:${DrilldownScope.signature(scope)}:${JSON.stringify(queryConfig)}`;
    if (lastScopeSignature.current === signature) { return; }
    lastScopeSignature.current = signature;
    dispatch({
      'drilldownConfig': queryConfig,
      'queryId': `dd-filter-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }, [dispatch, drilldownConfig, drilldownScope, groupBy, recordCount, stagePhase]);

  return null;
}
