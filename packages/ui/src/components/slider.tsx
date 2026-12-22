import { Slider as SliderPrimitive } from "@base-ui/react/slider";

import { cn } from "@vidcastx/ui/lib/utils";

/** Only where the exact number does not matter. */
function Slider({ className, defaultValue, value, min = 0, max = 100, ...props }: SliderPrimitive.Root.Props) {
  const _values = Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [value ?? min];

  return (
    <SliderPrimitive.Root
      className={cn("w-full", className)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex h-6 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track data-slot="slider-track" className="bg-track relative h-1.5 w-full rounded-full select-none">
          <SliderPrimitive.Indicator data-slot="slider-range" className="bg-primary h-full rounded-full select-none" />
          {Array.from({ length: _values.length }, (_, index) => (
            <SliderPrimitive.Thumb
              data-slot="slider-thumb"
              key={index}
              className="border-primary has-focus-visible:ring-ring has-focus-visible:ring-offset-background block size-5 shrink-0 rounded-full border-2 bg-white select-none after:absolute after:-inset-2 has-focus-visible:ring-2 has-focus-visible:ring-offset-2"
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
