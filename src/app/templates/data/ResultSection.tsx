import React from 'react';

import { cn } from '../../lib/cn.js';

type ResultSectionPropsType = {
  readonly 'actions'?: React.ReactNode;
  readonly 'children': React.ReactNode;
  readonly 'className'?: string;
  readonly 'context'?: React.ReactNode;
  readonly 'title': React.ReactNode;
};

export function ResultSection({ actions, children, className, context, title }: ResultSectionPropsType): React.JSX.Element {
  return (
    <section className={cn('flex min-h-0 flex-col gap-2', className)}>
      <header className='flex min-w-0 items-center justify-between gap-2'>
        <h3 className='min-w-0 truncate text-sm font-semibold normal-case text-[var(--foreground)]'>{title}</h3>
        {actions !== undefined && <div className='flex shrink-0 items-center gap-1'>{actions}</div>}
      </header>
      {context !== undefined && <div className='min-w-0'>{context}</div>}
      <div className='min-h-0'>{children}</div>
    </section>
  );
}
