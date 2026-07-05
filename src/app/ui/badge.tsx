import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '../lib/cn';

const badgeVariants = cva(
  'inline-flex min-w-0 max-w-full items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden',
  {
    'defaultVariants': {
      'variant': 'default'
    },
    'variants': {
      'variant': {
        'default':
          'border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
        'destructive':
          'border-transparent bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40',
        'outline':
          'text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        'secondary':
          'border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90'
      }
    }
  }
);

function shrinkableTextChildren(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return <span className='min-w-0 truncate'>{child}</span>;
    }
    return child;
  });
}

function Badge({
  asChild = false,
  children,
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { 'asChild'?: boolean }) {
  const Comp = asChild ? Slot : 'span';

  return (
    <Comp
      data-slot='badge'
      className={cn(badgeVariants({ 'variant': variant }), className)}
      {...props}
    >
      {asChild ? children : shrinkableTextChildren(children)}
    </Comp>
  );
}

export { Badge };
