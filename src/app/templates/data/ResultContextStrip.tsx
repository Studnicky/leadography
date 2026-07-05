import React from 'react';

import { cn } from '../../lib/cn.js';

type ResultContextStripPropsType = {
  readonly 'actions'?: React.ReactNode;
  readonly 'children': React.ReactNode;
  readonly 'className'?: string;
};

export function ResultContextStrip({ actions, children, className }: ResultContextStripPropsType): React.JSX.Element {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--foreground-muted)]', className)}>
      <div className='min-w-0 flex-1 truncate'>{children}</div>
      {actions !== undefined && <div className='flex shrink-0 items-center gap-1'>{actions}</div>}
    </div>
  );
}
