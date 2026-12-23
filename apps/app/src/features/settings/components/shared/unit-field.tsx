import { useId } from "react";

import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";

import { MarkedInput } from "#app/components/invalid-mark";

/** A short number with its unit beside it. The value stays text, so "" can mean "not set". */
export function UnitField({
  label,
  unit,
  description,
  placeholder,
  value,
  errors,
  onChange,
  onBlur,
}: {
  label: string;
  unit: string;
  description: string;
  placeholder?: string;
  value: string;
  /** What is wrong, if anything; it takes the help's place. */
  errors: ({ message?: string } | undefined)[];
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const id = useId();
  const invalid = errors.length > 0;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-3">
        <MarkedInput
          id={id}
          inputMode="numeric"
          autoComplete="off"
          wrapperClassName="w-24"
          className="tabular-nums"
          placeholder={placeholder}
          aria-invalid={invalid}
          aria-describedby={`${id}-help`}
          value={value}
          onBlur={onBlur}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        <span className="text-muted-foreground text-sm">{unit}</span>
      </div>
      {invalid ? (
        <FieldError id={`${id}-help`} errors={errors} />
      ) : (
        <FieldDescription id={`${id}-help`}>{description}</FieldDescription>
      )}
    </Field>
  );
}
