import React from 'react';

import { cn } from '../../lib/cn.js';
import { Pluralize } from '../../lib/Pluralize.js';

type ResultWindowFooterPropsType = {
  readonly 'actions'?: React.ReactNode;
  readonly 'className'?: string;
  readonly 'label'?: string;
  readonly 'totalCount': number;
  readonly 'visibleCount': number;
};

export function ResultWindowFooter({ actions, className, label = 'row', totalCount, visibleCount }: ResultWindowFooterPropsType): React.JSX.Element {
  const summary = visibleCount === totalCount
    ? Pluralize.of(totalCount, label)
    : `${visibleCount} of ${Pluralize.of(totalCount, label)}`;
  return (
    <footer className={cn('flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--foreground-muted)]', className)}>
      <span>{summary}</span>
      {actions !== undefined && <div className='flex shrink-0 items-center gap-1'>{actions}</div>}
    </footer>
  );
}
