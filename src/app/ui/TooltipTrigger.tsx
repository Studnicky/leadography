import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as React from 'react';

const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(function TooltipTrigger({ ...props }, ref) {
  return <TooltipPrimitive.Trigger ref={ref} data-slot='tooltip-trigger' {...props} />;
});
TooltipTrigger.displayName = 'TooltipTrigger';

export { TooltipTrigger };
