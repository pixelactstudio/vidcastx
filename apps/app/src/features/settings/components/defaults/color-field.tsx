import { useId } from "react";

import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { cn } from "@vidcastx/ui/lib/utils";

import { MarkedInput } from "#app/components/invalid-mark";

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** A color typed as `#rrggbb`, with a swatch that opens the system's color picker. */
export function ColorField({
  label,
  description,
  value,
  errors,
  onChange,
  onBlur,
}: {
  label: string;
  description: string;
  value: string;
  errors: ({ message?: string } | undefined)[];
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const id = useId();
  const invalid = errors.length > 0;
  const shown = HEX.test(value.trim()) ? value.trim() : null;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        {/* The swatch is the person's own color, not one of ours. */}
        <label
          className={cn(
            "border-border focus-within:ring-ring relative size-9 shrink-0 cursor-pointer rounded-md border focus-within:ring-2",
            shown ? null : "bg-secondary",
          )}
          style={shown ? { backgroundColor: shown } : undefined}
        >
          <span className="sr-only">Pick the {label.toLowerCase()}</span>
          <input
            type="color"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={shown ?? "#000000"}
            onChange={(event) => {
              onChange(event.target.value.toUpperCase());
            }}
          />
        </label>
        <MarkedInput
          id={id}
          autoComplete="off"
          placeholder="#3B82F6"
          wrapperClassName="w-40"
          aria-invalid={invalid}
          aria-describedby={`${id}-help`}
          value={value}
          onBlur={onBlur}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </div>
      {invalid ? (
        <FieldError id={`${id}-help`} errors={errors} />
      ) : (
        <FieldDescription id={`${id}-help`}>{description}</FieldDescription>
      )}
    </Field>
  );
}
