import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { DateField } from "#app/components/date-field";
import { useFieldContext } from "#app/components/form/form-context";

interface TextFieldProps {
  label: string;
  type?: "text" | "email" | "password" | "datetime-local";
  placeholder?: string;
  description?: string;
  autoComplete?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  /** A refusal that came from the server, shown like a validation error. */
  error?: string;
}

/** A labelled text input (or textarea) bound to the surrounding TanStack Form field. */
export function TextField({
  label,
  type = "text",
  description,
  multiline = false,
  error,
  ...inputProps
}: TextFieldProps) {
  const field = useFieldContext<string>();
  const unfit = field.state.meta.isTouched && !field.state.meta.isValid;
  const invalid = unfit || error !== undefined;
  const common = {
    id: field.name,
    name: field.name,
    value: field.state.value,
    "aria-invalid": invalid,
    onBlur: field.handleBlur,
    ...inputProps,
  };

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {multiline ? (
        <Textarea
          {...common}
          onChange={(event) => {
            field.handleChange(event.target.value);
          }}
        />
      ) : type === "datetime-local" ? (
        <DateField
          time
          id={field.name}
          value={field.state.value}
          onValueChange={field.handleChange}
          onBlur={field.handleBlur}
          aria-invalid={invalid}
        />
      ) : (
        <Input
          {...common}
          type={type}
          onChange={(event) => {
            field.handleChange(event.target.value);
          }}
        />
      )}
      {/* An error takes the place of the help. */}
      {unfit ? <FieldError errors={field.state.meta.errors} /> : null}
      {!unfit && error !== undefined ? <FieldError>{error}</FieldError> : null}
      {!invalid && description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}
