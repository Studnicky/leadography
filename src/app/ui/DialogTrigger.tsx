import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as React from 'react';

const DialogTrigger = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Trigger>
>(function DialogTrigger({ ...props }, ref) {
  return <DialogPrimitive.Trigger ref={ref} data-slot='dialog-trigger' {...props} />;
});
DialogTrigger.displayName = 'DialogTrigger';

export { DialogTrigger };
