import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as React from 'react';

import { cn } from '../lib/cn';

type TabsTriggerDensity = 'compact' | 'default';

const tabsTriggerDensity: Record<TabsTriggerDensity, string> = {
  'compact': 'h-7 px-2 py-0.5 text-xs',
  'default': 'h-[calc(100%-1px)] px-2 py-1 text-sm'
};

function shrinkableTextChildren(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return <span className='min-w-0 truncate'>{child}</span>;
    }
    return child;
  });
}

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
    readonly 'density'?: TabsTriggerDensity
  }
>(function TabsTrigger({ children, className, density = 'default', ...props }, ref) {
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      data-slot='tabs-trigger'
      data-density={density}
      className={cn(
        "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent font-medium whitespace-nowrap text-foreground transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:shadow-sm dark:text-muted-foreground dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 dark:data-[state=active]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        tabsTriggerDensity[density],
        className
      )}
      {...props}
    >
      {shrinkableTextChildren(children)}
    </TabsPrimitive.Trigger>
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export { TabsTrigger };
