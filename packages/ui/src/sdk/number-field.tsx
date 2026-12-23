import { NumberInput, NumberInputControl } from "@ui-sdk/react/number-input";

import { fieldSurface } from "@vidcastx/ui/components/input";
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
  /** A unit shown after the field, like `days`. */
  unit?: string;
  disabled?: boolean;
  invalid?: boolean;
  "aria-describedby"?: string;
  className?: string;
}

/** A short number field with its unit beside it (UI SDK Number Input): typed values clamp and snap on commit. */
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
      className={cn("flex items-center gap-2", className)}
    >
      <NumberInputControl
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onBlur={onBlur}
        className={cn(fieldSurface, "h-9 w-24 px-2.75 text-sm tabular-nums")}
      />
      {unit ? (
        <span className="text-muted-foreground text-sm" aria-hidden="true">
          {unit}
        </span>
      ) : null}
    </NumberInput>
  );
}
