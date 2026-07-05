import { CopyIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../lib/cn.js';
import { Button } from '../../ui/button.js';

type TechnicalDetailProps = {
  readonly 'className'?: string;
  readonly 'copyLabel'?: string;
  readonly 'label'?: string;
  readonly 'summary'?: string;
  readonly 'value': string;
};

function TechnicalDetail({
  className,
  copyLabel = 'Copy',
  label = 'Technical detail',
  summary = 'Show technical detail',
  value
}: TechnicalDetailProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  function handleCopyClick(): void {
    if (navigator.clipboard === undefined) {
      setCopied(false);
      return;
    }

    navigator.clipboard.writeText(value).then(
      () => {
        setCopied(true);
      },
      () => {
        setCopied(false);
      }
    );
  }

  return (
    <details className={cn('min-w-0 rounded-md border bg-muted/30 p-2', className)}>
      <summary className='cursor-pointer type-label text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'>
        {summary}
      </summary>
      <div className='mt-2 grid gap-2'>
        <div className='flex items-center justify-between gap-2'>
          <span className='type-label text-muted-foreground'>{label}</span>
          <Button aria-label={copyLabel} onClick={handleCopyClick} size='compact' type='button' variant='ghost'>
            <CopyIcon aria-hidden='true' />
            <span>{copied ? 'Copied' : copyLabel}</span>
          </Button>
        </div>
        <pre className='max-h-48 overflow-auto rounded-sm bg-background p-2 text-xs text-foreground'>
          <code>{value}</code>
        </pre>
      </div>
    </details>
  );
}

export { TechnicalDetail };
