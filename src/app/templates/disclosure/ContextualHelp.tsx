import { HelpCircleIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../lib/cn.js';
import { HelpTooltip } from '../../ui/HelpTooltip.js';

type ContextualHelpMode =
  | 'action'
  | 'assistant'
  | 'data'
  | 'field'
  | 'glossary'
  | 'overflow'
  | 'panel'
  | 'section'
  | 'utility';

type ContextualHelpPlacement = 'disclosure' | 'inline' | 'tooltip';

type ContextualHelpProps = {
  readonly 'className'?: string;
  readonly 'content': React.ReactNode;
  readonly 'label'?: string;
  readonly 'mode'?: ContextualHelpMode;
  readonly 'placement'?: ContextualHelpPlacement;
};

const classNameByMode: Record<ContextualHelpMode, string> = {
  'action': 'type-hint',
  'assistant': 'type-hint',
  'data': 'type-value',
  'field': 'type-hint',
  'glossary': 'underline decoration-dotted underline-offset-4',
  'overflow': 'type-hint',
  'panel': 'type-body',
  'section': 'type-hint',
  'utility': 'type-hint'
};

function ContextualHelp({
  className,
  content,
  label = 'Help',
  mode = 'field',
  placement = 'tooltip'
}: ContextualHelpProps): React.JSX.Element {
  if (placement === 'inline') {
    return (
      <p className={cn(classNameByMode[mode], 'text-muted-foreground', className)}>
        {content}
      </p>
    );
  }

  if (placement === 'disclosure') {
    return (
      <details className={cn('group min-w-0', className)} data-help-mode={mode}>
        <summary className='inline-flex cursor-pointer items-center gap-1 type-label text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'>
          <HelpCircleIcon aria-hidden='true' className='size-3.5' />
          {label}
        </summary>
        <div className='mt-1 type-hint text-muted-foreground'>
          {content}
        </div>
      </details>
    );
  }

  return (
    <HelpTooltip content={content}>
      <button
        aria-label={label}
        className={cn('inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
        data-help-mode={mode}
        type='button'
      >
        <HelpCircleIcon aria-hidden='true' className='size-3.5' />
      </button>
    </HelpTooltip>
  );
}

export { ContextualHelp };
