import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlDensity } from './ControlDensity';

const buttonVariants = cva(
  "inline-flex min-w-0 max-w-full items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    'defaultVariants': {
      'size': 'default',
      'variant': 'default'
    },
    'variants': {
      'size': {
        'compact': ControlDensity.button.compact,
        'default': ControlDensity.button.default,
        'icon': ControlDensity.button.icon,
        'iconCompact': ControlDensity.button.iconCompact,
        'lg': ControlDensity.button.lg,
        'sm': ControlDensity.button.sm
      },
      'variant': {
        'default':
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
        'destructive':
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40',
        'ghost':
          'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        'link': 'text-primary underline-offset-4 hover:underline',
        'outline':
          'border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50',
        'secondary':
          'bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80'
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

const Button = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<'button'> &
    VariantProps<typeof buttonVariants> & {
      'asChild'?: boolean
    }
>(function Button({ asChild = false, children, className, size, variant, ...props }, ref) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      ref={ref}
      data-slot='button'
      className={cn(buttonVariants({ 'className': className, 'size': size, 'variant': variant }))}
      {...props}
    >
      {asChild ? children : shrinkableTextChildren(children)}
    </Comp>
  );
});
Button.displayName = 'Button';

export { Button };
