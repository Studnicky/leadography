import React from 'react';

import { cn } from '../../lib/cn.js';

type TaxonomyLegendRowPropsType = {
  readonly 'action'?: string;
  readonly 'className'?: string;
  readonly 'disabled'?: boolean;
  readonly 'label': React.ReactNode;
  readonly 'meaning'?: string;
  readonly 'selected'?: boolean;
  readonly 'swatch'?: string;
};

export function TaxonomyLegendRow({ action, className, disabled = false, label, meaning, selected = false, swatch }: TaxonomyLegendRowPropsType): React.JSX.Element {
  return (
    <div
      aria-disabled={disabled}
      data-selected={selected}
      className={cn('grid grid-cols-[0.75rem_minmax(0,1fr)] items-start gap-2 rounded-md px-1 py-1 text-xs', selected ? 'bg-[var(--surface-raised)]' : '', disabled ? 'opacity-45' : '', className)}
    >
      <span className='mt-0.5 size-3 rounded-sm border border-[var(--border-subtle)]' style={swatch !== undefined ? { 'background': swatch } : undefined} />
      <span className='min-w-0'>
        <span className='block truncate text-[var(--foreground)]'>{label}</span>
        {meaning !== undefined && <span className='block text-[10px] leading-snug text-[var(--foreground-muted)]'>{meaning}</span>}
        {action !== undefined && <span className='block text-[10px] leading-snug text-[var(--foreground-faint)]'>{action}</span>}
      </span>
    </div>
  );
}
