import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlDensity } from './ControlDensity';

type TextareaDensity = keyof typeof ControlDensity.textarea;

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<'textarea'> & {
    readonly 'density'?: TextareaDensity
  }
>(function Textarea({ className, density = 'default', ...props }, ref) {
  return (
    <textarea
      ref={ref}
      data-slot='textarea'
      data-density={density}
      className={cn(
        'flex field-sizing-content w-full rounded-md border border-input bg-input/30 shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20',
        ControlDensity.textarea[density],
        className
      )}
      {...props}
    />
  );
});
Textarea.displayName = 'Textarea';

export { Textarea };
