import * as SliderPrimitive from '@radix-ui/react-slider';
import * as React from 'react';

import { cn } from '../lib/cn';

function DualSlider({
  className,
  thumbLabels,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  'thumbLabels'?: readonly string[];
}) {
  return (
    <SliderPrimitive.Root
      data-slot='dual-slider'
      className={cn(
        'relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot='dual-slider-track'
        className='relative grow overflow-hidden rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5'
      >
        <SliderPrimitive.Range
          data-slot='dual-slider-range'
          className='absolute rounded-full bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full'
        />
      </SliderPrimitive.Track>
      {(props.value ?? props.defaultValue ?? [0, 0]).map((_thumbValue, index) => {return (
        <SliderPrimitive.Thumb
          data-slot='dual-slider-thumb'
          key={index}
          aria-label={thumbLabels?.[index]}
          className='block size-4 shrink-0 rounded-full border border-primary bg-background shadow-xs transition-colors outline-none hover:ring-4 hover:ring-ring/50 focus-visible:ring-4 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50'
        />
      );})}
    </SliderPrimitive.Root>
  );
}

export { DualSlider };
