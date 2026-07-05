import { PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightCloseIcon, PanelRightOpenIcon } from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

import { DrilldownScope } from './drilldown/DrilldownScope.js';
import { MapBottomBar } from './map/MapBottomBar.js';
import { BottomTabBar } from './panels/BottomTabBar.js';
import { LeftPanel } from './panels/LeftPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { MachineProvider } from './react/MachineProvider.js';
import { shallowEqual } from './react/shallowEqual.js';
import { Button } from './ui/button.js';
import { useAppSelector } from './react/useAppSelector.js';
import { useDispatch } from './react/useDispatch.js';
import { MainStage } from './stage/MainStage.js';
import { Onboarding } from './onboarding/Onboarding.js';

const LEFT_RAIL = { 'default': 320, 'max': 460, 'min': 240 } as const;
const RIGHT_RAIL = { 'default': 340, 'max': 460, 'min': 260 } as const;
const BOTTOM_DRAWER = { 'default': 320, 'maxRatio': 0.68, 'min': 220 } as const;
const TABLET_BREAKPOINT_PX = 900;
const TABLET_LEFT_RAIL_DEFAULT = 270;
const TABLET_RIGHT_RAIL_DEFAULT = 270;
const STAGE_MIN_WIDTH = 220;
const STAGE_MIN_HEIGHT = 180;

type DragRailType = 'left' | 'right';

function clamp(value: number, min: number, max: number): number {
  const result = Math.min(max, Math.max(min, value));
  return result;
}

function initialRailWidth(rail: DragRailType): number {
  if (typeof window !== 'undefined' && window.innerWidth <= TABLET_BREAKPOINT_PX) {
    return rail === 'left' ? TABLET_LEFT_RAIL_DEFAULT : TABLET_RIGHT_RAIL_DEFAULT;
  }
  return rail === 'left' ? LEFT_RAIL.default : RIGHT_RAIL.default;
}

function maxBottomDrawerHeight(): number {
  if (typeof window === 'undefined') { return 448; }
  return Math.max(BOTTOM_DRAWER.min, Math.floor(window.innerHeight * BOTTOM_DRAWER.maxRatio));
}

function initialBottomDrawerHeight(): number {
  if (typeof window === 'undefined') { return BOTTOM_DRAWER.default; }
  const responsiveHeight = Math.round(window.innerHeight * 0.35);
  return clamp(responsiveHeight, BOTTOM_DRAWER.min, maxBottomDrawerHeight());
}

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
  const appVariant = useAppSelector((s) => { return s.variant; });
  const [leftRailWidth, setLeftRailWidth] = useState<number>(() => { return initialRailWidth('left'); });
  const [rightRailWidth, setRightRailWidth] = useState<number>(() => { return initialRailWidth('right'); });
  const [bottomDrawerHeight, setBottomDrawerHeight] = useState<number>(() => { return initialBottomDrawerHeight(); });
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [onboardingActive, setOnboardingActive] = useState<boolean>(() => { return !Onboarding.isComplete(); });
  const isGraphMode = mapMode === 'graph';
  const isUiLocked = onboardingActive || appVariant === 'ingesting';

  useEffect(() => {
    return Onboarding.subscribe(() => {
      setOnboardingActive(!Onboarding.isComplete());
    });
  }, []);

  useEffect(() => {
    function handleResize(): void {
      setLeftRailWidth((width) => {
        const otherRailWidth = rightCollapsed ? 0 : rightRailWidth;
        const maxWidth = Math.max(LEFT_RAIL.min, Math.min(LEFT_RAIL.max, window.innerWidth - otherRailWidth - STAGE_MIN_WIDTH));
        return clamp(width, LEFT_RAIL.min, maxWidth);
      });
      setRightRailWidth((width) => {
        const otherRailWidth = leftCollapsed ? 0 : leftRailWidth;
        const maxWidth = Math.max(RIGHT_RAIL.min, Math.min(RIGHT_RAIL.max, window.innerWidth - otherRailWidth - STAGE_MIN_WIDTH));
        return clamp(width, RIGHT_RAIL.min, maxWidth);
      });
      setBottomDrawerHeight((height) => {
        const maxHeight = Math.min(maxBottomDrawerHeight(), Math.max(BOTTOM_DRAWER.min, window.innerHeight - STAGE_MIN_HEIGHT));
        return clamp(height, BOTTOM_DRAWER.min, maxHeight);
      });
    }

    window.addEventListener('resize', handleResize);
    handleResize();
    return () => { window.removeEventListener('resize', handleResize); };
  }, [leftCollapsed, leftRailWidth, rightCollapsed, rightRailWidth]);

  function startRailDrag(rail: DragRailType, event: React.MouseEvent<HTMLButtonElement>): void {
    if (isUiLocked) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = rail === 'left' ? leftRailWidth : rightRailWidth;

    function handleMouseMove(moveEvent: MouseEvent): void {
      const delta = moveEvent.clientX - startX;
      if (rail === 'left') {
        const otherRailWidth = rightCollapsed ? 0 : rightRailWidth;
        const maxWidth = Math.max(LEFT_RAIL.min, Math.min(LEFT_RAIL.max, window.innerWidth - otherRailWidth - STAGE_MIN_WIDTH));
        setLeftRailWidth(clamp(startWidth + delta, LEFT_RAIL.min, maxWidth));
        return;
      }
      const otherRailWidth = leftCollapsed ? 0 : leftRailWidth;
      const maxWidth = Math.max(RIGHT_RAIL.min, Math.min(RIGHT_RAIL.max, window.innerWidth - otherRailWidth - STAGE_MIN_WIDTH));
      setRightRailWidth(clamp(startWidth - delta, RIGHT_RAIL.min, maxWidth));
    }

    function handleMouseUp(): void {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    }

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp, { 'once': true });
  }

  function startBottomDrawerDrag(event: React.MouseEvent<HTMLButtonElement>): void {
    if (isUiLocked) {
      return;
    }
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = bottomDrawerHeight;

    function handleMouseMove(moveEvent: MouseEvent): void {
      const delta = moveEvent.clientY - startY;
      const maxHeight = Math.min(maxBottomDrawerHeight(), Math.max(BOTTOM_DRAWER.min, window.innerHeight - STAGE_MIN_HEIGHT));
      setBottomDrawerHeight(clamp(startHeight - delta, BOTTOM_DRAWER.min, maxHeight));
    }

    function handleMouseUp(): void {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    }

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp, { 'once': true });
  }

  return (
    <>
      <DrilldownFilterSync />
      <ToastHost />
      <main
        className='layout-app-shell h-dvh overflow-hidden bg-[var(--background)]'
        style={{
          '--layout-rail-left-width': leftCollapsed ? '0px' : `${leftRailWidth}px`,
          '--layout-rail-right-width': rightCollapsed ? '0px' : `${rightRailWidth}px`,
          '--layout-bottom-drawer-height': `${bottomDrawerHeight}px`
        } as React.CSSProperties}
      >
        <aside aria-label='Configuration' className='layout-rail layout-rail-left border-r flex flex-col'>
          {!leftCollapsed && (
            <>
              <Button type='button' variant='ghost' size='iconCompact' className='layout-rail-collapse-button layout-rail-collapse-button-left' aria-label='Collapse configuration rail' disabled={isUiLocked} onClick={() => { setLeftCollapsed(true); }}>
                <PanelLeftCloseIcon />
              </Button>
              <button type='button' className='layout-rail-resize-handle layout-rail-resize-handle-left' aria-label='Resize configuration rail' disabled={isUiLocked} onMouseDown={(event) => { if (!isUiLocked) { startRailDrag('left', event); } }} />
            </>
          )}
          <LeftPanel disabled={isUiLocked} />
        </aside>
        <section className='layout-stage relative min-w-0 overflow-hidden'>
          <MainStage isLocked={isUiLocked} />
          {!isGraphMode && <MapBottomBar isLocked={isUiLocked} />}
          {isUiLocked ? (
            <div className='absolute inset-0 z-20 bg-[var(--background)]/75 text-xs sm:text-sm px-3 flex items-center justify-center text-center'>
              <p className='type-section max-w-64'>
                App interactions are locked while Myrm completes onboarding and ingestion is running.
              </p>
            </div>
          ) : null}
        </section>
        <aside aria-label='Myrm assistant' className='layout-rail layout-rail-right border-l flex flex-col'>
          {!rightCollapsed && (
            <>
              <Button type='button' variant='ghost' size='iconCompact' className='layout-rail-collapse-button layout-rail-collapse-button-right' aria-label='Collapse Myrm rail' disabled={isUiLocked} onClick={() => { setRightCollapsed(true); }}>
                <PanelRightCloseIcon />
              </Button>
              <button type='button' className='layout-rail-resize-handle layout-rail-resize-handle-right' aria-label='Resize Myrm rail' disabled={isUiLocked} onMouseDown={(event) => { if (!isUiLocked) { startRailDrag('right', event); } }} />
            </>
          )}
          <MyrmPanel disabled={isUiLocked} />
        </aside>
        <footer className='layout-bottom-drawer min-w-0 border-t flex flex-col'>
          <button type='button' className='layout-bottom-drawer-resize-handle' aria-label='Resize bottom drawer' disabled={isUiLocked} onMouseDown={startBottomDrawerDrag} />
          <BottomTabBar disabled={isUiLocked} />
        </footer>
        {leftCollapsed && (
          <Button type='button' variant='outline' size='iconCompact' className='layout-rail-reveal layout-rail-reveal-left' aria-label='Show configuration rail' disabled={isUiLocked} onClick={() => { setLeftCollapsed(false); }}>
            <PanelLeftOpenIcon />
          </Button>
        )}
        {rightCollapsed && (
          <Button type='button' variant='outline' size='iconCompact' className='layout-rail-reveal layout-rail-reveal-right' aria-label='Show Myrm rail' disabled={isUiLocked} onClick={() => { setRightCollapsed(false); }}>
            <PanelRightOpenIcon />
          </Button>
        )}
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
