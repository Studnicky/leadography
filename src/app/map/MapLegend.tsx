/**
 * MapLegend — collapsible, tabbed legend overlay for the deck.gl map canvas.
 *
 * Two tabs: "Pocket Tiers" (the interactive tier-filter rows, F-M-2 — each dispatches
 * `SET_TIER_FILTER` to show/hide that tier's pockets on the map; the
 * bottom-tab pocket counts are unaffected, they read the unfiltered data)
 * and "Encodings" (every other visual encoding across the 2D (MapView) and
 * 3D (_GlobeView) map modes: node size, campaign-association arcs, trips
 * flow, heatmap density, drilldown scope, and inferred-geo faintness).
 *
 * Positioned top-left, the map stage's only empty corner (2D/3D/Graph mode
 * switcher and D-pad occupy the top-right, the daypart scrubber the
 * bottom-left, attribution the bottom-right) — the toggle opens the panel
 * downward and left-aligned.
 *
 * @module
 */

import { Layers } from 'lucide-react';
import React, { useLayoutEffect, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { Tooltip } from '../ui/Tooltip.js';
import { TooltipContent } from '../ui/TooltipContent.js';
import { TooltipTrigger } from '../ui/TooltipTrigger.js';
import { Legend } from '../vocab/Legend.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { MapOverlayControl } from './MapOverlayControl.js';

const _legendOpenStore = new PersistedStore<boolean>(StorageKeys.MAP_LEGEND_OPEN);

type LegendTabType = 'encodings' | 'tiers';

const _legendTabStore = new PersistedStore<LegendTabType>(StorageKeys.MAP_LEGEND_ACTIVE_TAB);

// Top-left corner — the map stage's only unoccupied corner, so no stacking
// offset is needed (compare StageModeControl/D-pad's top-right cluster).
const LEGEND_TOGGLE_TOP_PX = 12;

type LegendItemShape = {
  readonly 'label': string;
  readonly 'meaning'?: string;
  readonly 'swatch'?: [number, number, number, number] | string;
  readonly 'symbol'?: React.ReactNode;
};

// Gap kept between the toggle and the panel, and as breathing room off the
// viewport edge when the panel's height is clamped to available space.
const PANEL_GAP_PX = 4;
const PANEL_MAX_HEIGHT_VH_RATIO = 0.7;

const PANEL_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '6px',
  'left': 0,
  'overflowY': 'auto',
  'position': 'absolute',
  'top': `calc(100% + ${PANEL_GAP_PX}px)`,
  'width': '200px'
};

// CSS custom properties (theme roles), same idiom as HEATMAP_SYMBOL/FAINT_SWATCH
// below — these repaint with theme/palette instead of a hardcoded literal, and
// match the same 'map-trips'/'map-drilldown-scope' roles LeadoLayerFactory's
// TripsLayer/drilldown-scope ScatterplotLayer read for their WebGL colors.
const TRIPS_SWATCH = 'var(--map-trips)';
const DRILLDOWN_SWATCH = 'var(--map-drilldown-scope)';

// Both ends read from the iridis heat-scale-*/heat-poison-* role ramps (F-X-20)
// so the gradient repaints with theme/palette, matching the map's own heatmap
// layer (LeadoLayerFactory's 'heat-scale'/'heat-poison' color ranges) instead
// of a hardcoded literal drifting out of sync with it.
const HEATMAP_SYMBOL: React.ReactNode = (
  <span
    style={{
      'background': 'linear-gradient(90deg, var(--heat-scale-2) 0%, var(--heat-poison-2) 100%)',
      'borderRadius': '2px',
      'display': 'inline-block',
      'height': '10px',
      'width': '10px'
    }}
  />
);

// F-X-20: was a hardcoded rgba() literal — now the same faint/muted role every
// other faint-text surface in the app already resolves against, so it repaints
// with theme/palette instead of staying fixed.
const FAINT_SWATCH = 'var(--foreground-faint)';

// Tier rows are real filter toggles (F-M-2) — each click sets that tier's
// map-view visibility. Dimmed + aria-pressed=false when off; full-strength
// + aria-pressed=true (the quiet default) when on.
const TIER_ROW_ENABLED_STYLE: React.CSSProperties = { 'opacity': 1 };
const TIER_ROW_DISABLED_STYLE: React.CSSProperties = { 'opacity': 0.4 };

function tierSwatchCss(rgba: readonly [number, number, number, number]): string {
  const [r, g, b, a] = rgba;
  return `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;
}

/** One Pocket Tiers legend row — a real toggle, not the shared static `Legend` list. */
function TierRow({ enabled, palette, tier }: {
  readonly 'enabled': boolean;
  readonly 'palette': Record<string, [number, number, number, number]> | null;
  readonly 'tier': Protocol.LeadTierType;
}): React.JSX.Element {
  const dispatch = useDispatch();
  const entry = TierVocab.get(tier);
  const rgba = TierVocab.resolve(tier, palette);
  const hint = enabled ? `Hide ${entry.label} pockets on the map` : `Show ${entry.label} pockets on the map`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-pressed={enabled}
          className='flex h-auto w-full items-start justify-start gap-2 rounded px-1 py-0.5 text-left font-normal hover:bg-accent'
          onClick={() => { dispatch({ 'enabled': !enabled, 'tier': tier, 'type': 'SET_TIER_FILTER' }); }}
          style={enabled ? TIER_ROW_ENABLED_STYLE : TIER_ROW_DISABLED_STYLE}
          type='button'
          variant='ghost'
        >
          <span
            className='mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm'
            style={{ 'backgroundColor': tierSwatchCss(rgba) }}
          />
          <span className='flex flex-col gap-0'>
            <span className='text-[var(--foreground)] text-xs leading-none'>{entry.label}</span>
            <span className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5'>{entry.meaning}</span>
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

/** Pocket Tiers tab content — real click-to-filter rows (F-M-2) + a "showing X of Y" line when filtered. */
function TierFilterSection(): React.JSX.Element {
  const { palette, tierFilter } = useAppSelector(
    (s) => {return { 'palette': s.palette, 'tierFilter': s.tierFilter };},
    shallowEqual
  );
  const paletteRgba = palette?.rgba ?? null;
  const tiers = TierVocab.all();
  const enabledCount = tiers.filter((t) => { const result = tierFilter[t.tier];
    return result; }).length;
  return (
    <div className='flex flex-col gap-1'>
      {tiers.map((t) => { return <TierRow enabled={tierFilter[t.tier]} key={t.tier} palette={paletteRgba} tier={t.tier} />; })}
      {enabledCount < tiers.length && (
        <p className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5'>
          {`Showing ${enabledCount} of ${tiers.length} tiers`}
        </p>
      )}
    </div>
  );
}

const ENCODING_ITEMS: readonly LegendItemShape[] = [
  {
    'label': 'Node size',
    'meaning': 'Proportional to event volume',
    'symbol': (
      <span style={{ 'color': 'var(--foreground-muted)', 'fontSize': '10px', 'lineHeight': '1' }}>
        {'●'}
      </span>
    )
  },
  {
    'label': 'Arc',
    'meaning': 'Campaign association — pockets joined by shared campaign',
    'symbol': (
      <span style={{ 'color': 'var(--foreground-muted)', 'fontSize': '13px', 'lineHeight': '1' }}>
        {'⌒'}
      </span>
    )
  },
  {
    'label': 'Trips (animated)',
    'meaning': 'Click → lead conversion path',
    'swatch': TRIPS_SWATCH
  },
  {
    'label': 'Heatmap',
    'meaning': 'Density — green = scale, red = poison',
    'symbol': HEATMAP_SYMBOL
  },
  {
    'label': 'Cyan overlay',
    'meaning': 'Active drilldown query boundary',
    'swatch': DRILLDOWN_SWATCH
  },
  {
    'label': 'Faint node',
    'meaning': 'Inferred geo — approximate location',
    'swatch': FAINT_SWATCH
  }
];

/** Collapsible, tabbed legend overlay for the deck.gl map canvas (2D and 3D modes). */
export function MapLegend(): React.JSX.Element {
  const [open, setOpen] = useState<boolean>(() => { return _legendOpenStore.get() ?? true; });
  const [activeTab, setActiveTab] = useState<LegendTabType>(() => { return _legendTabStore.get() ?? 'tiers'; });
  const toggleRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [panelMaxHeightPx, setPanelMaxHeightPx] = useState(
    () => { return window.innerHeight * PANEL_MAX_HEIGHT_VH_RATIO; }
  );

  // The panel opens DOWNWARD from the toggle (top-left anchor), so its
  // available height must be measured from the toggle's actual on-screen
  // position rather than a fixed vh unit — the map canvas that hosts this
  // overlay can be shorter than the full viewport, which decouples `vh`
  // from the space really available below the anchor.
  useLayoutEffect(() => {
    if (toggleRef.current === null) {
      return undefined;
    }

    function measure(): void {
      const toggleEl = toggleRef.current;
      if (toggleEl === null) {
        return;
      }
      const availableBelowPx = window.innerHeight - toggleEl.getBoundingClientRect().bottom - PANEL_GAP_PX;
      const capPx = window.innerHeight * PANEL_MAX_HEIGHT_VH_RATIO;
      setPanelMaxHeightPx(Math.max(0, Math.min(availableBelowPx, capPx)));
    }

    measure();

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(overlayRef.current?.parentElement ?? document.body);
    window.addEventListener('resize', measure);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const toggleLabel = open ? 'Hide map legend' : 'Show map legend';

  return (
    <MapOverlayControl position='left' ref={overlayRef} topPx={LEGEND_TOGGLE_TOP_PX}>
      <Collapsible
        onOpenChange={(next) => {
          setOpen(next);
          _legendOpenStore.set(next);
        }}
        open={open}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <CollapsibleTrigger asChild>
              <Button
                aria-label={toggleLabel}
                className='h-full w-full rounded-full px-0 text-[var(--foreground)]'
                ref={toggleRef}
                type='button'
                variant='ghost'
              >
                <Layers aria-hidden='true' size={16} />
              </Button>
            </CollapsibleTrigger>
          </TooltipTrigger>
          <TooltipContent>{toggleLabel}</TooltipContent>
        </Tooltip>
        <CollapsibleContent style={{ ...PANEL_STYLE, 'maxHeight': panelMaxHeightPx }}>
          <Tabs
            className='gap-0'
            onValueChange={(value) => {
              const tab = value as LegendTabType;
              setActiveTab(tab);
              _legendTabStore.set(tab);
            }}
            value={activeTab}
          >
            <TabsList className='w-full h-7 rounded-none bg-transparent border-b border-[var(--border)] justify-start gap-0 px-0'>
              <TabsTrigger className='text-[10px] px-2 h-full flex-1' value='tiers'>Pocket Tiers</TabsTrigger>
              <TabsTrigger className='text-[10px] px-2 h-full flex-1' value='encodings'>Encodings</TabsTrigger>
            </TabsList>
            <TabsContent className='m-0 p-2.5' value='tiers'>
              <TierFilterSection />
            </TabsContent>
            <TabsContent className='m-0 p-2.5' value='encodings'>
              <Legend items={ENCODING_ITEMS} />
            </TabsContent>
          </Tabs>
        </CollapsibleContent>
      </Collapsible>
    </MapOverlayControl>
  );
}
