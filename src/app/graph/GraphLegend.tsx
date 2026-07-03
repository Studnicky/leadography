/**
 * GraphLegend — collapsible legend overlay for the dark graph canvas.
 *
 * Renders pocket tiers, node types, and edge types in a floating panel
 * that the user can toggle open or closed.
 *
 * @module
 */

import type React from 'react';

import { Layers } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/button.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Legend } from '../vocab/Legend.js';
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

const PANEL_BACKGROUND_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)'
};

const TOGGLE_BACKGROUND_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 85%, transparent)'
};

const EDGE_ITEMS: readonly { 'label': string; 'meaning': string }[] = [
  { 'label': 'identity',    'meaning': 'Same entity across sources' },
  { 'label': 'derivedFrom', 'meaning': 'Data lineage' },
  { 'label': 'campaign',    'meaning': 'Shared campaign ID' },
  { 'label': 'offer',       'meaning': 'Shared offer ID' },
  { 'label': 'click',       'meaning': 'Shared click ID' },
  { 'label': 'transaction', 'meaning': 'Shared transaction ID' },
  { 'label': 'lead',        'meaning': 'Shared lead ID' }
];

type GraphLegendProps = {
  /**
   * Live theme palette's role-name → RGBA map, or null to use the static
   * fallback colors. Passed through to `TierVocab.resolve`/`OntologyPalette.resolve`
   * so the legend swatches always match the colors actually rendered on the
   * canvas, including on theme/palette change.
   */
  'palette'?: Record<string, [number, number, number, number]> | null;
};

/** Collapsible legend overlay for the graph canvas. */
export function GraphLegend({ palette = null }: GraphLegendProps): React.JSX.Element {
  const [open, setOpen] = useState(true);

  const tierItems = TierVocab.all().map((t) => {
    return { 'label': t.label, 'meaning': t.meaning, 'swatch': TierVocab.resolve(t.tier, palette) };
  });

  const nodeItems = OntologyPalette.all().map((e) => {
    return { 'label': e.label, 'swatch': OntologyPalette.resolve(e.classIri, palette) };
  });

  const edgeItems = EDGE_ITEMS.map((e) => {
    return {
      'label': e.label,
      'meaning': e.meaning,
      'symbol': <span className='text-sm leading-none text-muted-foreground'>–</span>
    };
  });

  return (
    <Collapsible className='absolute left-3 top-3 z-10' onOpenChange={setOpen} open={open}>
      <CollapsibleTrigger asChild>
        <Button
          aria-label={open ? 'Hide legend' : 'Show legend'}
          className='h-7 w-7 rounded-full p-0 text-[var(--foreground)] hover:bg-transparent'
          style={TOGGLE_BACKGROUND_STYLE}
          title={open ? 'Hide legend' : 'Show legend'}
          type='button'
          variant='ghost'
        >
          <Layers aria-hidden='true' size={16} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent
        className='mt-1 w-[min(180px,calc(100vw-24px))] max-h-[70vh] overflow-y-auto rounded-md border border-border p-2.5'
        style={PANEL_BACKGROUND_STYLE}
      >
        <Legend title='Pocket Tiers' items={tierItems} />
        <hr className='my-2 border-border' />
        <Legend title='Node Types' items={nodeItems} />
        <hr className='my-2 border-border' />
        <Legend title='Edge Types' items={edgeItems} />
      </CollapsibleContent>
    </Collapsible>
  );
}
