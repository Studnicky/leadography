import { Dpad } from '../dpad/Dpad.js';
import { GraphExplorer } from '../graph/GraphExplorer.js';
import { LeadoMap } from '../map/LeadoMap.js';
import { useAppState } from '../react/useAppState.js';
import { StageControllerProvider } from './StageControllerProvider.js';
import { StageModeControl } from './StageModeControl.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'height': '100%',
  'position': 'relative',
  'width': '100%'
};

function StageContent(): React.JSX.Element {
  const state = useAppState();
  const isGraph = state.mapMode === 'graph';
  return (
    <div style={CONTAINER_STYLE}>
      {isGraph ? <GraphExplorer /> : <LeadoMap />}
      <StageModeControl />
      <Dpad />
    </div>
  );
}

export function MainStage(): React.JSX.Element {
  return (
    <StageControllerProvider>
      <StageContent />
    </StageControllerProvider>
  );
}
