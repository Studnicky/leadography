import { Command } from 'cmdk';
import * as React from 'react';

import { cn } from '../../lib/cn.js';

type CommandSearchDensity = 'compact' | 'default' | 'rail';

type CommandSearchFrameProps = {
  readonly 'children': React.ReactNode;
  readonly 'className'?: string;
  readonly 'density'?: CommandSearchDensity;
  readonly 'empty': React.ReactNode;
  readonly 'label': string;
  readonly 'loading'?: React.ReactNode;
  readonly 'onValueChange'?: (value: string) => void;
  readonly 'placeholder'?: string;
  readonly 'value'?: string;
};

const classNameByDensity: Record<CommandSearchDensity, string> = {
  'compact': 'gap-1 text-xs',
  'default': 'gap-2 text-sm',
  'rail': 'gap-1 text-xs'
};

function CommandSearchFrame({
  children,
  className,
  density = 'default',
  empty,
  label,
  loading,
  onValueChange,
  placeholder = 'Search',
  value
}: CommandSearchFrameProps): React.JSX.Element {
  return (
    <Command
      className={cn('grid min-w-0 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-sm', classNameByDensity[density], className)}
      label={label}
      {...(onValueChange === undefined ? {} : { 'onValueChange': onValueChange })}
      {...(value === undefined ? {} : { 'value': value })}
    >
      <Command.Input
        className='h-9 min-w-0 border-b bg-transparent px-3 text-inherit outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring data-[density=compact]:h-7 data-[density=rail]:h-7'
        data-density={density}
        placeholder={placeholder}
      />
      <Command.List className='max-h-72 overflow-y-auto p-1'>
        {loading !== undefined && (
          <Command.Loading className='px-2 py-1.5 type-hint text-muted-foreground'>
            {loading}
          </Command.Loading>
        )}
        <Command.Empty className='px-2 py-1.5 type-hint text-muted-foreground'>
          {empty}
        </Command.Empty>
        {children}
      </Command.List>
    </Command>
  );
}

export { CommandSearchFrame };
