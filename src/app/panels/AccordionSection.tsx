/**
 * AccordionSection — a collapsible section with a heading trigger and an
 * optional help tooltip, shared by every panel that groups controls under
 * disclosure headers (LeftPanel's Upload/Demo Data, TuningPanel's config
 * groups).
 *
 * @module
 */

import { HelpCircle } from 'lucide-react';
import * as React from 'react';
import { useState } from 'react';

import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Tooltip } from '../ui/Tooltip.js';
import { TooltipContent } from '../ui/TooltipContent.js';
import { TooltipTrigger } from '../ui/TooltipTrigger.js';

export function AccordionSection({ children, defaultOpen = false, headingLevel = 'h3', helpContext, label, onOpenChange, 'open': controlledOpen }: {
  'children': React.ReactNode;
  'defaultOpen'?: boolean;
  /** h2 for top-level panel sections, h3 for sections nested within one. */
  'headingLevel'?: 'h2' | 'h3';
  'helpContext'?: string;
  'label': string;
  /** Notified on every open/close, controlled or not — lets a caller (e.g. a jump-to-control link elsewhere) drive this section open. */
  'onOpenChange'?: (open: boolean) => void;
  /** Omit for the default uncontrolled behavior (internal state, seeded by defaultOpen); pass to drive this section's open state externally. */
  'open'?: boolean;
}): React.JSX.Element {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const handleOpenChange = (next: boolean): void => {
    if (controlledOpen === undefined) { setInternalOpen(next); }
    onOpenChange?.(next);
  };
  const HeadingTag = headingLevel;
  return (
    <Collapsible open={open} onOpenChange={handleOpenChange} className='border-b border-[var(--border-subtle)]'>
      <div className='w-full flex items-center hover:bg-[var(--surface-raised)]'>
        <CollapsibleTrigger className='type-section flex-1 flex items-center justify-between px-3 py-2 hover:text-[var(--foreground)]! text-left'>
          {/* text-[inherit]! carries the trigger's hover color down through
           * the heading's own .type-section rule (an unlayered utility, so
           * it otherwise wins over the parent's layered hover: color). */}
          <HeadingTag className='type-section text-[inherit]!'>{label}</HeadingTag>
          <span className='text-[var(--foreground-faint)]'>{open ? '−' : '+'}</span>
        </CollapsibleTrigger>
        {helpContext !== undefined && (
          <Tooltip>
            <TooltipTrigger
              type='button'
              aria-label={`Explain ${label}`}
              className='h-6 w-6 mr-1.5 shrink-0 inline-flex items-center justify-center rounded-md text-[var(--foreground-faint)] hover:bg-[var(--surface-raised)] hover:text-[var(--primary)] transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
            >
              <HelpCircle className='size-3.5' />
            </TooltipTrigger>
            <TooltipContent side='right' className='max-w-64 text-left text-[11px]'>
              {helpContext}
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      <CollapsibleContent>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
