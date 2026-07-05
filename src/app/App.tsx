import { PanelBottomCloseIcon, PanelBottomOpenIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightCloseIcon, PanelRightOpenIcon } from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

import { MapBottomBar } from './map/MapBottomBar.js';
import { BottomTabBar } from './panels/BottomTabBar.js';
import { LeftPanel } from './panels/LeftPanel.js';
import { MyrmPanel } from './panels/MyrmPanel.js';
import { ToastHost } from './panels/ToastHost.js';
import { MachineProvider } from './react/MachineProvider.js';
import { Button } from './ui/button.js';
import { useAppSelector } from './react/useAppSelector.js';
import { MainStage } from './stage/MainStage.js';
import { Onboarding } from './onboarding/Onboarding.js';

const LEFT_RAIL = { 'default': 320, 'max': 460, 'min': 240 } as const;
const RIGHT_RAIL = { 'default': 340, 'max': 460, 'min': 260 } as const;
const BOTTOM_DRAWER = { 'default': 320, 'maxRatio': 0.68, 'min': 220 } as const;
const BOTTOM_GUTTER_HEIGHT = 40;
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
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [onboardingActive, setOnboardingActive] = useState<boolean>(() => { return !Onboarding.isComplete(); });
  const bottomDrawerHeightRef = useRef(bottomDrawerHeight);
  const isGraphMode = mapMode === 'graph';
  const isUiLocked = onboardingActive || appVariant === 'ingesting';

  useEffect(() => {
    return Onboarding.subscribe(() => {
      setOnboardingActive(!Onboarding.isComplete());
    });
  }, []);

  useEffect(() => {
    bottomDrawerHeightRef.current = bottomDrawerHeight;
  }, [bottomDrawerHeight]);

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

  function toggleBottomDrawer(): void {
    if (isUiLocked) {
      return;
    }
    setBottomCollapsed((collapsed) => {
      if (collapsed) {
        setBottomDrawerHeight(bottomDrawerHeightRef.current);
        return false;
      }
      bottomDrawerHeightRef.current = bottomDrawerHeight;
      return true;
    });
  }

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
    if (bottomCollapsed) {
      setBottomCollapsed(false);
    }
    const startY = event.clientY;
    const startHeight = bottomCollapsed ? bottomDrawerHeightRef.current : bottomDrawerHeight;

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
      <ToastHost />
      <main
        className='layout-app-shell h-dvh overflow-hidden bg-[var(--background)]'
        style={{
          '--layout-rail-left-width': leftCollapsed ? '0px' : `${leftRailWidth}px`,
          '--layout-rail-right-width': rightCollapsed ? '0px' : `${rightRailWidth}px`,
          '--layout-bottom-drawer-height': bottomCollapsed ? '0px' : `${bottomDrawerHeight}px`
        } as React.CSSProperties}
      >
        <aside aria-label='Configuration' className='layout-rail layout-rail-left border-r flex flex-col'>
          <LeftPanel disabled={isUiLocked} />
        </aside>
        <div className='layout-rail-gutter layout-rail-gutter-left'>
          <button type='button' className='layout-rail-resize-handle layout-rail-resize-handle-left' aria-label='Resize configuration rail' disabled={isUiLocked} onMouseDown={(event) => { if (!isUiLocked) { startRailDrag('left', event); } }} />
          <Button
            type='button'
            variant='outline'
            size='iconCompact'
            className='layout-rail-toggle-button'
            aria-label={leftCollapsed ? 'Show configuration rail' : 'Collapse configuration rail'}
            disabled={isUiLocked}
            onClick={() => { setLeftCollapsed((collapsed) => { return !collapsed; }); }}
          >
            {leftCollapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
          </Button>
        </div>
        <section className='layout-stage relative min-w-0 overflow-hidden'>
          <MainStage isLocked={false} />
          {!isGraphMode && <MapBottomBar isLocked={false} />}
        </section>
        <div className='layout-rail-gutter layout-rail-gutter-right'>
          <button type='button' className='layout-rail-resize-handle layout-rail-resize-handle-right' aria-label='Resize Myrm rail' disabled={isUiLocked} onMouseDown={(event) => { if (!isUiLocked) { startRailDrag('right', event); } }} />
          <Button
            type='button'
            variant='outline'
            size='iconCompact'
            className='layout-rail-toggle-button'
            aria-label={rightCollapsed ? 'Show Myrm rail' : 'Collapse Myrm rail'}
            disabled={isUiLocked}
            onClick={() => { setRightCollapsed((collapsed) => { return !collapsed; }); }}
          >
            {rightCollapsed ? <PanelRightOpenIcon /> : <PanelRightCloseIcon />}
          </Button>
        </div>
        <aside aria-label='Myrm assistant' className='layout-rail layout-rail-right border-l flex flex-col'>
          <MyrmPanel disabled={isUiLocked} />
        </aside>
        <div className='layout-bottom-gutter'>
          <button
            type='button'
            className='layout-bottom-drawer-resize-handle'
            aria-label='Resize bottom drawer'
            disabled={isUiLocked}
            onMouseDown={startBottomDrawerDrag}
          />
          <Button
            type='button'
            variant='outline'
            size='iconCompact'
            className='layout-bottom-drawer-toggle-button'
            aria-label={bottomCollapsed ? 'Show bottom drawer' : 'Collapse bottom drawer'}
            disabled={isUiLocked}
            onMouseDown={(event) => { event.stopPropagation(); }}
            onClick={toggleBottomDrawer}
          >
            {bottomCollapsed ? <PanelBottomOpenIcon /> : <PanelBottomCloseIcon />}
          </Button>
        </div>
        <footer className={`layout-bottom-drawer min-w-0 border-t flex flex-col${bottomCollapsed ? ' layout-bottom-drawer-collapsed' : ''}`}>
          <BottomTabBar disabled={isUiLocked} />
        </footer>
      </main>
    </>
  );
}
