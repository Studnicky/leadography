import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as React from 'react';

import { cn } from '../lib/cn';

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot='dialog-overlay'
      // bg-black/50 is a deliberate theme-invariant, not a missed token: a modal
      // backdrop dims whatever's behind it uniformly regardless of light/dark
      // mode or the user's hue seed. Every other surface color in this app is
      // derived from the iridis role schema; routing the scrim through that
      // same seed-derived pipeline would tint the backdrop with the active hue
      // instead of neutrally dimming it.
      className={cn(
        'fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
        className
      )}
      {...props}
    />
  );
}

export { DialogOverlay };
