import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlDensity } from './ControlDensity';

type TableHeadDensity = keyof typeof ControlDensity.table.head;

function TableHead({
  className,
  density = 'default',
  ...props
}: React.ComponentProps<'th'> & {
  readonly 'density'?: TableHeadDensity
}) {
  return (
    <th
      data-slot='table-head'
      data-density={density}
      className={cn(
        'text-start align-middle font-medium whitespace-nowrap text-foreground *:[[role=checkbox]]:translate-y-0.5',
        ControlDensity.table.head[density],
        className
      )}
      {...props}
    />
  );
}

export { TableHead };
