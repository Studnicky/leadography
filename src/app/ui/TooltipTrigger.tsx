import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as React from 'react';

const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(function TooltipTrigger({ ...props }, ref) {
  return <TooltipPrimitive.Trigger data-slot='tooltip-trigger' ref={ref} {...props} />;
});

export { TooltipTrigger };
