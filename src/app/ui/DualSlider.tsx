import * as SliderPrimitive from '@radix-ui/react-slider';
import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlDensity } from './ControlDensity';

type DualSliderDensity = keyof typeof ControlDensity.slider;

const DualSlider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
    readonly 'density'?: DualSliderDensity
    readonly 'thumbLabels'?: readonly string[]
  }
>(function DualSlider({ className, density = 'default', thumbLabels, ...props }, ref) {
  return (
    <SliderPrimitive.Root
      ref={ref}
      data-slot='dual-slider'
      data-density={density}
      className={cn(
        'relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot='dual-slider-track'
        className={cn(
          'relative grow overflow-hidden rounded-full bg-muted data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5',
          ControlDensity.slider[density].track
        )}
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
          className={cn(
            'block shrink-0 rounded-full border border-primary bg-background shadow-xs transition-colors outline-none hover:ring-4 hover:ring-ring/50 focus-visible:ring-4 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
            ControlDensity.slider[density].thumb
          )}
        />
      );})}
    </SliderPrimitive.Root>
  );
});
DualSlider.displayName = 'DualSlider';

export { DualSlider };
