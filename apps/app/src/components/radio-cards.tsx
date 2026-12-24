import type { ReactNode } from "react";

import { Label } from "@vidcastx/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";
import { cn } from "@vidcastx/ui/lib/utils";

export interface RadioCardOption<T extends string> {
  value: T;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

interface RadioCardsProps<T extends string> {
  /** The visible name of the group. */
  label: string;
  hideLabel?: boolean;
  id: string;
  value: T;
  options: readonly RadioCardOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  /** The grid the cards sit in; one column by default. */
  className?: string;
}

/** One choice of a few, each in its own card with a line on what it means. */
export function RadioCards<T extends string>({
  label,
  hideLabel = false,
  id,
  value,
  options,
  onChange,
  disabled,
  className,
}: RadioCardsProps<T>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label id={`${id}-label`} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </Label>
      <RadioGroup
        aria-labelledby={`${id}-label`}
        value={value}
        disabled={disabled}
        className={className}
        onValueChange={(next) => {
          const chosen = options.find((option) => option.value === next);
          if (chosen) onChange(chosen.value);
        }}
      >
        {options.map((option) => (
          <Label
            key={option.value}
            className={cn(
              "has-data-checked:border-primary has-data-checked:ring-primary flex items-start gap-3 rounded-xl border p-4 transition-colors has-data-checked:ring-1",
              // One choice that cannot be taken is greyed; a group that cannot be used at all is faded.
              option.disabled ? "bg-muted cursor-not-allowed" : "cursor-pointer",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <RadioGroupItem value={option.value} disabled={option.disabled} className="mt-0.5 shrink-0" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{option.label}</span>
              {option.hint ? <span className="text-muted-foreground text-sm font-normal">{option.hint}</span> : null}
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}
