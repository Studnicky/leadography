/**
 * GraphLegend — collapsible, tabbed legend overlay for the graph canvas.
 *
 * Two tabs: "Pocket Tiers" (the same tier swatches MapLegend shows; read-only
 * here — the interactive tier toggle lives only in `MapLegend`'s "Pocket
 * Tiers" tab, but `GraphExplorer` respects the SAME drilldown-derived tier
 * tier selection it passes down as the `tierSelection` prop below, so disabled
 * tiers dim here too, and a "showing X of Y tiers" hint reflects that shared
 * state) and "Types" (node ontology classes plus edge
 * relationship kinds). Shares its overlay chrome, open/tab persistence, and
 * viewport-aware height clamp with `MapLegend` so the two canvases present
 * one consistent legend family from the D-pad's layer cell.
 *
 * @module
 */

import { Layers } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';
import { PersistedStore } from '../../storage/PersistedStore.js';
import { StorageKeys } from '../../storage/StorageKeys.js';
import { DpadButtonChrome } from '../dpad/DpadButtonChrome.js';
import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { CategoricalColor } from '../theme/CategoricalColor.js';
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
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

const _legendOpenStore = new PersistedStore<boolean>(StorageKeys.GRAPH_LEGEND_OPEN);

type LegendTabType = 'tiers' | 'types';

const _legendTabStore = new PersistedStore<LegendTabType>(StorageKeys.GRAPH_LEGEND_ACTIVE_TAB);

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Shared top-edge rhythm with the mode switcher, stat rail, and D-pad.
const LEGEND_TOGGLE_TOP_PX = 12;

const PANEL_GAP_PX = 4;
const PANEL_MAX_HEIGHT_VH_RATIO = 0.7;

// A tier disabled in the shared drilldown scope (F-M-2/F-M-legend-2) reads as
// dimmed here too — same alpha-only dim (never the label text) as MapLegend's
// own `tierSwatchCss`, so the AAA-paired label never drops below its declared
// contrastPairs ratio.
const DISABLED_SWATCH_ALPHA_SCALE = 0.5;

// Matches AppMachine's InitialState default (all tiers enabled) — used when
// no `tierSelection` prop is supplied, same "quiet default" convention as
// `palette`'s own `null` default below.
const DEFAULT_TIER_SELECTION: Record<Protocol.LeadTierType, boolean> = {
  'poison': true,
  'scale': true,
  'uncertain': true,
  'watchlist': true
};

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

/** owl:sameAs — mirrors GraphQuery's own local constant (not exported by LeadographyIris). */
const OWL_SAME_AS = `${LeadographyIris.OWL}sameAs` as const;

/**
 * One row per edge relationship kind, `predicate` being the exact IRI
 * `GraphBuffers` colors edges by — so a swatch here always matches the
 * color actually rendered on the canvas for that relationship.
 */
const EDGE_ITEMS: readonly { 'label': string; 'meaning': string; 'predicate': string }[] = [
  { 'label': 'identity',    'meaning': 'Same entity across sources', 'predicate': OWL_SAME_AS },
  { 'label': 'derivedFrom', 'meaning': 'Data lineage', 'predicate': LeadographyIris.provWasDerivedFrom },
  { 'label': 'source',      'meaning': 'Shared source or platform', 'predicate': LeadographyIris.platformPred },
  { 'label': 'campaign',    'meaning': 'Shared campaign ID', 'predicate': LeadographyIris.campaignIdPred },
  { 'label': 'offer',       'meaning': 'Shared offer ID', 'predicate': LeadographyIris.offerIdPred },
  { 'label': 'page',        'meaning': 'Shared landing page', 'predicate': LeadographyIris.landingPageUrlPred },
  { 'label': 'click',       'meaning': 'Shared click ID', 'predicate': LeadographyIris.clickIdPred },
  { 'label': 'transaction', 'meaning': 'Shared transaction ID', 'predicate': LeadographyIris.transactionIdPred },
  { 'label': 'lead',        'meaning': 'Shared lead ID', 'predicate': LeadographyIris.leadIdPred }
];

type GraphLegendProps = {
  /**
   * Live theme palette's role-name → RGBA map, or null to use the static
   * fallback colors. Passed through to `TierVocab.resolve`/`OntologyPalette.resolve`
   * so the legend swatches always match the colors actually rendered on the
   * canvas, including on theme/palette change.
   */
  'palette'?: Record<string, [number, number, number, number]> | null;
  /**
   * Drilldown tier selection (F-M-2/F-M-legend-2) — passed down from
   * `GraphExplorer`'s own drilldown-derived tier selection read (the same
   * convention `palette` already follows here), rather than read via a second
   * `useAppSelector` call in this component, so this component stays usable
   * outside a `MachineProvider` (see graph-legend-render.test.ts).
   * Defaults to all-enabled, matching `AppMachine`'s initial state.
   */
  'tierSelection'?: Record<Protocol.LeadTierType, boolean>;
  /** Renders the legend trigger in the D-pad layer cell. */
  'embedded'?: boolean;
};

type TypesSectionProps = {
  readonly 'palette': Record<string, [number, number, number, number]> | null;
};

/** Node/edge type tab content, split from Pocket Tiers the same way MapLegend splits tiers/encodings. */
function TypesSection({ palette }: TypesSectionProps): React.JSX.Element {
  const nodeItems = OntologyPalette.all().map((e) => {
    return { 'label': e.label, 'swatch': OntologyPalette.resolve(e.classIri, palette) };
  });

  const edgeItems = EDGE_ITEMS.map((e) => {
    return {
      'label': e.label,
      'meaning': e.meaning,
      'swatch': CategoricalColor.resolve(e.predicate, palette)
    };
  });

  return (
    <div className='flex flex-col gap-2.5'>
      <Legend title='Node Types' items={nodeItems} />
      <hr className='border-[var(--border)]' />
      <Legend title='Edge Types' items={edgeItems} />
    </div>
  );
}

/** Collapsible, tabbed legend overlay for the graph canvas. */
export function GraphLegend({ embedded = false, palette = null, tierSelection = DEFAULT_TIER_SELECTION }: GraphLegendProps): React.JSX.Element {
  const [open, setOpen] = useState<boolean>(() => { return _legendOpenStore.get() ?? true; });
  const [activeTab, setActiveTab] = useState<LegendTabType>(() => { return _legendTabStore.get() ?? 'tiers'; });
  const toggleRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  // Starts unclamped; browser layout measurement applies the real clamp after
  // mount while static/server renders stay free of `window` references.
  const [panelMaxHeightPx, setPanelMaxHeightPx] = useState<number | null>(null);

  // Same viewport-aware clamp as MapLegend: the panel opens downward from a
  // top-anchored toggle, so its available height must be measured from the
  // toggle's actual on-screen position rather than a fixed vh unit.
  useBrowserLayoutEffect(() => {
    if (toggleRef.current === null) {
      return undefined;
    }

    function measure(): void {
      const toggleEl = toggleRef.current;
      if (toggleEl === null) {
        return;
      }
      const overlayEl = overlayRef.current;
      const stageRect = overlayEl?.closest('[data-graph-surface]')?.getBoundingClientRect();
      const viewportRect = document.documentElement.getBoundingClientRect();
      const stageHeight = stageRect?.height ?? viewportRect.height;
      const stageBottom = stageRect?.bottom ?? viewportRect.bottom;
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

  const tiers = TierVocab.all();
  const tierItems = tiers.map((t) => {
    const enabled = tierSelection[t.tier];
    const [r, g, b, a] = TierVocab.resolve(t.tier, palette);
    const alpha = enabled ? a / 255 : (a / 255) * DISABLED_SWATCH_ALPHA_SCALE;
    return { 'label': t.label, 'meaning': t.meaning, 'swatch': `rgba(${r},${g},${b},${alpha.toFixed(3)})` };
  });
  const enabledTierCount = tiers.filter((t) => { const result = tierSelection[t.tier];
    return result; }).length;

  const toggleLabel = open ? 'Hide graph legend' : 'Show graph legend';
  const panelStyle = embedded ? PANEL_RIGHT_STYLE : PANEL_LEFT_STYLE;
  const contentStyle = panelMaxHeightPx === null ? panelStyle : { ...panelStyle, 'maxHeight': panelMaxHeightPx };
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
      <CollapsibleContent style={contentStyle}>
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
            <TabsTrigger className='text-[10px] px-2 h-full flex-1' value='types'>Types</TabsTrigger>
          </TabsList>
          <TabsContent className='m-0 p-2.5' value='tiers'>
            <div className='flex flex-col gap-1'>
              <Legend items={tierItems} />
              {enabledTierCount < tiers.length && (
                <p className='text-[10px] text-[var(--foreground-muted)] leading-snug mt-0.5'>
                  {`Showing ${enabledTierCount} of ${tiers.length} tiers`}
                </p>
              )}
            </div>
          </TabsContent>
          <TabsContent className='m-0 p-2.5' value='types'>
            <TypesSection palette={palette} />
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
