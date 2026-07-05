import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlDensity } from './ControlDensity';

type TableCellDensity = keyof typeof ControlDensity.table.cell;

function TableCell({
  className,
  density = 'default',
  ...props
}: React.ComponentProps<'td'> & {
  readonly 'density'?: TableCellDensity
}) {
  return (
    <td
      data-slot='table-cell'
      data-density={density}
      className={cn(
        'align-middle whitespace-nowrap *:[[role=checkbox]]:translate-y-0.5',
        ControlDensity.table.cell[density],
        className
      )}
      {...props}
    />
  );
}

export { TableCell };
