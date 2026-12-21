import { Add01Icon, MinusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";

import { cn } from "@vidcastx/ui/lib/utils";

interface NumberFieldProps {
  /** The input's id, so a `<label htmlFor>` names it. */
  id?: string;
  name?: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
  onBlur?: () => void;
  min?: number;
  max?: number;
  step?: number;
  /** A unit shown after the number, like `s`. */
  unit?: string;
  disabled?: boolean;
  invalid?: boolean;
  "aria-describedby"?: string;
  className?: string;
}

const STEP_BUTTON =
  "text-muted-foreground hover:bg-muted hover:text-foreground flex w-9 shrink-0 items-center justify-center transition-colors outline-none data-disabled:pointer-events-none data-disabled:opacity-40";

/** A number input with step buttons (UI SDK Number Input): typed values clamp and snap on commit. */
export function NumberField({
  id,
  name,
  value,
  onValueChange,
  onBlur,
  min,
  max,
  step = 1,
  unit,
  disabled,
  invalid = false,
  "aria-describedby": describedBy,
  className,
}: NumberFieldProps) {
  return (
    <NumberInput
      name={name}
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => {
        onValueChange(next);
      }}
      className={cn("w-full", className)}
    >
      <NumberInputGroup
        data-invalid={invalid ? "" : undefined}
        className="border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-ring/20 data-invalid:border-destructive flex h-9 w-full items-stretch overflow-hidden rounded-md border transition-[color,box-shadow,border-color] focus-within:ring-4 data-disabled:opacity-50"
      >
        <NumberInputDecrement aria-label="Decrease" className={cn(STEP_BUTTON, "border-r")}>
          <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} className="size-3.5" aria-hidden="true" />
        </NumberInputDecrement>
        <NumberInputControl
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onBlur={onBlur}
          className="min-w-0 flex-1 bg-transparent px-2 text-center text-sm tabular-nums outline-none"
        />
        {unit ? (
          <span className="text-muted-foreground flex items-center pr-2 text-sm" aria-hidden="true">
            {unit}
          </span>
        ) : null}
        <NumberInputIncrement aria-label="Increase" className={cn(STEP_BUTTON, "border-l")}>
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-3.5" aria-hidden="true" />
        </NumberInputIncrement>
      </NumberInputGroup>
    </NumberInput>
  );
}
