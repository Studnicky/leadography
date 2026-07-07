/**
 * MapLegend — collapsible, tabbed legend overlay for the deck.gl map canvas.
 *
 * Two tabs: "Pocket Tiers" (the interactive tier rows, F-M-2 — each dispatches
 * `SET_TIER_FILTER`, which updates the active drilldown scope and re-queries the
 * scoped app surfaces)
 * and "Encodings" (F-M-legend-2 — real `Switch` toggles, the same Label+Switch
 * convention as the LLM Config tab's provider rows, for every independently-
 * renderable overlay layer: campaign-association arcs and the tier heatmap
 * dispatch `SET_LAYER_VISIBILITY`; trips flow reads/dispatches the SAME
 * `tripsVisible` state as the map's own trips pill, so the two never disagree;
 * the drilldown-scope cyan overlay also dispatches `SET_LAYER_VISIBILITY`.
 * Node size and inferred-geo faintness are per-datum properties of the single
 * always-present nodes layer, not independent layers, so they stay
 * descriptive-only rows in the shared read-only `Legend` component).
 *
 * Rendered as the D-pad's layer cell. The toggle opens the panel downward
 * from the D-pad's bottom-right slot.
 *
 * @module
 */

import { Layers } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import { DpadButtonChrome } from '../dpad/DpadButtonChrome.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Label } from '../ui/label.js';
import { Switch } from '../ui/switch.js';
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

// Shared top-edge rhythm with the mode switcher, stat rail, and D-pad.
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

const PANEL_BASE_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '6px',
  'overflowY': 'auto',
  'position': 'absolute',
  'top': `calc(100% + ${PANEL_GAP_PX}px)`,
  'width': '200px',
  'zIndex': 30
};

const PANEL_LEFT_STYLE: React.CSSProperties = {
  ...PANEL_BASE_STYLE,
  'left': 0
};

const PANEL_RIGHT_STYLE: React.CSSProperties = {
  ...PANEL_BASE_STYLE,
  'right': 0
};

// CSS custom properties (theme roles), same idiom as HEATMAP_SYMBOL/FAINT_SWATCH
// below — these repaint with theme/palette instead of a hardcoded literal, and
// match the same 'map-trips'/'map-drilldown-scope' roles LeadoLayerFactory's
// TripsLayer/drilldown-scope ScatterplotLayer read for their WebGL colors.
const TRIPS_SWATCH = 'var(--map-trips)';
const DRILLDOWN_SWATCH = 'var(--map-drilldown-scope)';
const GEOHASH_COARSE_SWATCH = 'var(--map-geohash-coarse)';
const GEOHASH_FINE_SWATCH = 'var(--map-geohash-fine)';

// Both ends read from the iridis heat-scale-*/heat-poison-* role ramps (F-X-20)
// so the gradient repaints with theme/palette, matching the map's own heatmap
// layer (LeadoLayerFactory's 'heat-scale'/'heat-poison' color ranges) instead
// of a hardcoded literal drifting out of sync with it.
const HEATMAP_SYMBOL: React.ReactNode = (
  <span className='inline-block h-2.5 w-2.5 rounded-sm bg-[linear-gradient(90deg,var(--heat-scale-2)_0%,var(--heat-poison-2)_100%)]' />
);

// F-X-20: was a hardcoded rgba() literal — now the same faint/muted role every
// other faint-text surface in the app already resolves against, so it repaints
// with theme/palette instead of staying fixed.
const FAINT_SWATCH = 'var(--foreground-faint)';

// Tier rows update the drilldown tier dimension (F-M-2). Disabled rows dim only the (decorative, non-text)
// swatch's alpha; the label stays at full opacity and swaps to the
// `foreground-muted` token instead, so the AAA-paired text never drops
// below its declared contrastPairs ratio the way a flat opacity multiply
// would.
const DISABLED_SWATCH_ALPHA_SCALE = 0.5;

function tierSwatchCss(rgba: readonly [number, number, number, number], enabled: boolean): string {
  const [r, g, b, a] = rgba;
  const alpha = enabled ? a / 255 : (a / 255) * DISABLED_SWATCH_ALPHA_SCALE;
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

/** One Pocket Tiers legend row — same Label+Switch convention as `EncodingSwitchRow`/the Config tab's provider rows, not a bespoke Button-toggle. */
function TierRow({ disabled = false, enabled, palette, tier }: {
  readonly 'disabled'?: boolean;
  readonly 'enabled': boolean;
  readonly 'palette': Record<string, [number, number, number, number]> | null;
  readonly 'tier': Protocol.LeadTierType;
}): React.JSX.Element {
  const dispatch = useDispatch();
  const entry = TierVocab.get(tier);
  const rgba = TierVocab.resolve(tier, palette);
  const id = `legend-tier-${tier}`;
  return (
    <div className='flex items-center gap-2 px-1 py-0.5'>
      <span
        className='h-2.5 w-2.5 shrink-0 rounded-sm'
        style={{ 'backgroundColor': tierSwatchCss(rgba, enabled) }}
      />
      <Label className='flex flex-1 cursor-pointer flex-col items-start gap-0' htmlFor={id}>
        <span className='text-xs leading-none text-[var(--foreground)]'>{entry.label}</span>
        <span className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5 font-normal'>{entry.meaning}</span>
      </Label>
      <Switch
        checked={enabled}
        disabled={disabled}
        id={id}
        onCheckedChange={(checked) => {
          if (disabled) { return; }
          dispatch({ 'enabled': checked, 'queryId': `dd-tier-${tier}-${Date.now()}`, 'tier': tier, 'type': 'SET_TIER_FILTER' });
        }}
      />
    </div>
  );
}

/** Pocket Tiers tab content — controls the drilldown tier dimension. */
function TierScopeSection({ disabled = false }: { readonly 'disabled'?: boolean }): React.JSX.Element {
  const { drilldownScope, palette } = useAppSelector(
    (s) => {return { 'drilldownScope': s.drilldownScope, 'palette': s.palette };},
    shallowEqual
  );
  const paletteRgba = palette?.rgba ?? null;
  const tiers = TierVocab.all();
  const tierSelection = DrilldownScope.tierSelection(drilldownScope);
  const enabledCount = tiers.filter((t) => { const result = tierSelection[t.tier];
    return result; }).length;
  return (
    <div className='flex flex-col gap-1'>
      {tiers.map((t) => { return <TierRow disabled={disabled} enabled={tierSelection[t.tier]} key={t.tier} palette={paletteRgba} tier={t.tier} />; })}
      {enabledCount < tiers.length && (
        <p className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5'>
          {`Showing ${enabledCount} of ${tiers.length} tiers`}
        </p>
      )}
    </div>
  );
}

// Node size and inferred-geo faintness are per-datum properties of the single
// always-present pocket-nodes layer (LeadoLayerFactory.nodes) — there is no
// independent layer to add/remove, so these stay descriptive-only rows in the
// shared read-only `Legend` component instead of becoming switches.
const DESCRIPTIVE_ENCODING_ITEMS: readonly LegendItemShape[] = [
  {
    'label': 'Node size',
    'meaning': 'Proportional to event volume',
    'symbol': (
      <span className='text-[10px] leading-none text-[var(--foreground-muted)]'>
        {'●'}
      </span>
    )
  },
  {
    'label': 'Faint node',
    'meaning': 'Inferred geo — approximate location',
    'swatch': FAINT_SWATCH
  }
];

const ARC_SYMBOL: React.ReactNode = (
  <span className='text-[13px] leading-none text-[var(--foreground-muted)]'>
    {'⌒'}
  </span>
);

/** One Encodings legend row driven by a real Switch — same Label+Switch convention as the LLM Config tab's provider rows. */
function EncodingSwitchRow({ checked, disabled = false, id, label, meaning, onCheckedChange, swatch, symbol }: {
  readonly 'checked': boolean;
  readonly 'disabled'?: boolean;
  readonly 'id': string;
  readonly 'label': string;
  readonly 'meaning': string;
  readonly 'onCheckedChange': (checked: boolean) => void;
  readonly 'swatch'?: [number, number, number, number] | string;
  readonly 'symbol'?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className='flex items-center gap-2 px-1 py-0.5'>
      {swatch !== undefined && (
        <span className='h-2.5 w-2.5 shrink-0 rounded-sm' style={{ 'backgroundColor': typeof swatch === 'string' ? swatch : `rgba(${swatch[0]},${swatch[1]},${swatch[2]},${(swatch[3] / 255).toFixed(3)})` }} />
      )}
      {symbol !== undefined && (
        <span className='flex h-2.5 w-2.5 shrink-0 items-center justify-center'>{symbol}</span>
      )}
      <Label className='flex flex-1 cursor-pointer flex-col items-start gap-0' htmlFor={id}>
        <span className='text-xs leading-none text-[var(--foreground)]'>{label}</span>
        <span className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5 font-normal'>{meaning}</span>
      </Label>
      <Switch checked={checked} disabled={disabled} id={id} onCheckedChange={onCheckedChange} />
    </div>
  );
}

/** Encodings tab content — real Switch toggles for every independently-renderable overlay layer (F-M-legend-2), plus the descriptive-only rows for per-datum properties of the always-present nodes layer. */
function EncodingsSection({
  arcSummary = null,
  disabled = false
}: {
  readonly 'arcSummary'?: Protocol.ArcAssociationSummaryType | null;
  readonly 'disabled'?: boolean;
}): React.JSX.Element {
  const { geohashLod, layerVisibility, trips, tripsPending, tripsVisible } = useAppSelector(
    (s) => {return { 'geohashLod': s.geohashLod, 'layerVisibility': s.layerVisibility, 'trips': s.trips, 'tripsPending': s.tripsPending, 'tripsVisible': s.tripsVisible };},
    shallowEqual
  );
  const dispatch = useDispatch();

  // Mirrors TripsToggle's own handleToggle exactly — one source of truth for
  // trips visibility, read/dispatched identically from both surfaces, so the
  // legend row and the map's trips pill can never disagree.
  function handleTripsToggle(checked: boolean): void {
    if (disabled) { return; }
    if (checked) {
      dispatch({ 'queryId': `trips-${Date.now()}`, 'type': 'REQUEST_TRIPS' });
    } else {
      dispatch({ 'type': 'SET_TRIPS_VISIBLE', 'visible': false });
    }
  }

  const tripsMeaning = tripsVisible && trips.length === 0
    ? 'No click→lead pairs in this dataset'
    : 'Click → lead conversion path';
  const arcMeaning = arcSummary !== null && arcSummary.omittedCandidateCount > 0
    ? `Campaign association — showing ${arcSummary.returned.toLocaleString()} strongest of ${arcSummary.candidateCount.toLocaleString()} candidate edges`
    : 'Campaign association — pockets joined by shared campaign';

  return (
    <div className='flex flex-col gap-2.5'>
      <div className='flex flex-col gap-1'>
        <EncodingSwitchRow
          disabled={disabled}
          checked={layerVisibility.arcs}
          id='legend-encoding-arcs'
          label='Arc'
          meaning={arcMeaning}
          onCheckedChange={(checked) => { dispatch({ 'layer': 'arcs', 'type': 'SET_LAYER_VISIBILITY', 'visible': checked }); }}
          symbol={ARC_SYMBOL}
        />
        <EncodingSwitchRow
          disabled={disabled || tripsPending}
          checked={tripsVisible}
          id='legend-encoding-trips'
          label='Trips (animated)'
          meaning={tripsMeaning}
          onCheckedChange={handleTripsToggle}
          swatch={TRIPS_SWATCH}
        />
        <EncodingSwitchRow
          disabled={disabled}
          checked={layerVisibility.heatmap}
          id='legend-encoding-heatmap'
          label='Heatmap'
          meaning='Density — independent scale and poison ramps'
          onCheckedChange={(checked) => { dispatch({ 'layer': 'heatmap', 'type': 'SET_LAYER_VISIBILITY', 'visible': checked }); }}
          symbol={HEATMAP_SYMBOL}
        />
        <EncodingSwitchRow
          disabled={disabled}
          checked={layerVisibility.drilldownScope}
          id='legend-encoding-drilldown-scope'
          label='Drilldown overlay'
          meaning='Active drilldown query boundary'
          onCheckedChange={(checked) => { dispatch({ 'layer': 'drilldownScope', 'type': 'SET_LAYER_VISIBILITY', 'visible': checked }); }}
          swatch={DRILLDOWN_SWATCH}
        />
        <EncodingSwitchRow
          disabled={disabled}
          checked={geohashLod.coarse}
          id='legend-encoding-geohash-coarse'
          label='Coarse cells'
          meaning='Geohash aggregation — regional-scale cell counts'
          onCheckedChange={(checked) => { dispatch({ 'level': 'coarse', 'type': 'SET_GEOHASH_LOD', 'visible': checked }); }}
          swatch={GEOHASH_COARSE_SWATCH}
        />
        <EncodingSwitchRow
          disabled={disabled}
          checked={geohashLod.fine}
          id='legend-encoding-geohash-fine'
          label='Fine cells'
          meaning='Geohash aggregation — neighborhood-scale cell counts'
          onCheckedChange={(checked) => { dispatch({ 'level': 'fine', 'type': 'SET_GEOHASH_LOD', 'visible': checked }); }}
          swatch={GEOHASH_FINE_SWATCH}
        />
      </div>
      <hr className='border-[var(--border)]' />
      <Legend items={DESCRIPTIVE_ENCODING_ITEMS} />
    </div>
  );
}

/** Collapsible, tabbed legend overlay for the deck.gl map canvas (2D and 3D modes). */
export function MapLegend({
  arcSummary = null,
  disabled = false,
  embedded = false
}: {
  readonly 'arcSummary'?: Protocol.ArcAssociationSummaryType | null;
  readonly 'disabled'?: boolean;
  readonly 'embedded'?: boolean;
}): React.JSX.Element {
  const [open, setOpen] = useState<boolean>(() => { return _legendOpenStore.get() ?? true; });
  const [activeTab, setActiveTab] = useState<LegendTabType>(() => { return _legendTabStore.get() ?? 'tiers'; });
  const toggleRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [panelMaxHeightPx, setPanelMaxHeightPx] = useState(0);

  // The panel opens downward from the toggle, so its available height is
  // measured from the toggle's actual on-screen position rather than a fixed
  // vh unit. The map canvas that hosts this overlay can be shorter than the
  // full viewport, which decouples `vh` from the space really available below
  // the anchor.
  useLayoutEffect(() => {
    if (toggleRef.current === null) {
      return undefined;
    }

    function measure(): void {
      const toggleEl = toggleRef.current;
      if (toggleEl === null) {
        return;
      }
      const overlayEl = overlayRef.current;
      const stageRect = overlayEl?.closest('[data-map-surface]')?.getBoundingClientRect();
      const parentHeight = overlayEl?.parentElement?.getBoundingClientRect().height ?? 0;
      const parentBottom = overlayEl?.parentElement?.getBoundingClientRect().bottom ?? parentHeight;
      const stageHeight = stageRect?.height ?? parentHeight;
      const stageBottom = stageRect?.bottom ?? parentBottom;
      const availableBelowPx = stageBottom - toggleEl.getBoundingClientRect().bottom - PANEL_GAP_PX;
      const capPx = stageHeight * PANEL_MAX_HEIGHT_VH_RATIO;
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

  // Radix's Collapsible has no built-in outside-click dismissal (unlike
  // Popover/DropdownMenu) — only registered while open, so a click on the
  // toggle button (inside overlayRef's subtree) never races this listener.
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handleOutsideClick(event: MouseEvent): void {
      if (overlayRef.current === null) {
        return;
      }
      if (event.target instanceof Node && overlayRef.current.contains(event.target)) {
        return;
      }
      setOpen(false);
      _legendOpenStore.set(false);
    }

    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [open]);

  const toggleLabel = open ? 'Hide map legend' : 'Show map legend';
  const panelStyle = embedded ? PANEL_RIGHT_STYLE : PANEL_LEFT_STYLE;
  const body = (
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
              className={embedded ? DpadButtonChrome.className : 'h-full w-full rounded-full px-0 text-[var(--foreground)]'}
              ref={toggleRef}
              style={embedded ? DpadButtonChrome.style : undefined}
              type='button'
              variant='ghost'
            >
              <Layers aria-hidden='true' size={16} />
            </Button>
          </CollapsibleTrigger>
        </TooltipTrigger>
        <TooltipContent>{toggleLabel}</TooltipContent>
      </Tooltip>
      <CollapsibleContent style={{ ...panelStyle, 'maxHeight': panelMaxHeightPx }}>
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
            <TierScopeSection disabled={disabled} />
          </TabsContent>
          <TabsContent className='m-0 p-2.5' value='encodings'>
            <EncodingsSection arcSummary={arcSummary} disabled={disabled} />
          </TabsContent>
        </Tabs>
      </CollapsibleContent>
    </Collapsible>
  );

  if (embedded) {
    return (
      <div className='relative grid h-full w-full' ref={overlayRef}>
        {body}
      </div>
    );
  }

  return (
    <MapOverlayControl position='left' ref={overlayRef} topPx={LEGEND_TOGGLE_TOP_PX}>
      {body}
    </MapOverlayControl>
  );
}
