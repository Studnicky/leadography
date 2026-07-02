import { LoaderCircle } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/cn';

type SpinnerProps = {
  /** Visible label shown next to the spinner (e.g. "Running insight…"). */
  'label'?: string;
} & React.ComponentProps<'div'>;

/**
 * Spinner — the one shared loading indicator every projection-driven panel
 * uses while its query is in flight (F-U-8). Respects
 * `prefers-reduced-motion` via Tailwind's `motion-reduce:` variant instead of
 * a custom media query.
 */
export function Spinner({ className, label, ...props }: SpinnerProps): React.JSX.Element {
  return (
    <div
      className={cn('flex items-center gap-2 text-[11px] text-[var(--foreground-muted)]', className)}
      role='status'
      {...props}
    >
      <LoaderCircle aria-hidden='true' className='size-3.5 animate-spin motion-reduce:animate-none' />
      {label !== undefined ? <span>{label}</span> : <span className='sr-only'>Loading…</span>}
    </div>
  );
}
