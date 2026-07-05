import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';
import * as React from 'react';

const CollapsibleTrigger = React.forwardRef<
  React.ElementRef<typeof CollapsiblePrimitive.CollapsibleTrigger>,
  React.ComponentPropsWithoutRef<typeof CollapsiblePrimitive.CollapsibleTrigger>
>(function CollapsibleTrigger({
  ...props
}, ref) {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      data-slot='collapsible-trigger'
      ref={ref}
      {...props}
    />
  );
});

export { CollapsibleTrigger };
