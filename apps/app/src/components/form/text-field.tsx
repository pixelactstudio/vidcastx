import { AlertCircle } from "@untitledui/icons";

import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Textarea } from "@vidcastx/ui/components/textarea";
import { cn } from "@vidcastx/ui/lib/utils";
import { PasswordField } from "@vidcastx/ui/sdk/password-field";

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
  /** For the input itself, such as a taller textarea. */
  className?: string;
  /** `lg` is the 44px field of the pages before sign-in. */
  size?: "default" | "lg";
  /** A refusal that came from the server, shown like a validation error. */
  error?: string;
}

/** A labelled text input (or textarea) bound to the surrounding TanStack Form field. A password can be shown. */
export function TextField({
  label,
  type = "text",
  description,
  multiline = false,
  size,
  className,
  error,
  ...inputProps
}: TextFieldProps) {
  const field = useFieldContext<string>();
  const unfit = field.state.meta.isTouched && !field.state.meta.isValid;
  const invalid = unfit || error !== undefined;
  // Under the large fields, help and errors are the size of the text around them.
  const hintClass = size === "lg" ? "text-sm" : undefined;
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
          className={className}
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
      ) : type === "password" ? (
        <PasswordField
          {...inputProps}
          id={field.name}
          name={field.name}
          value={field.state.value}
          onValueChange={field.handleChange}
          onBlur={field.handleBlur}
          invalid={invalid}
          size={size}
        />
      ) : (
        <div className="relative">
          <Input
            {...common}
            size={size}
            type={type}
            className={cn(size === "lg" && invalid && "pr-10", className)}
            onChange={(event) => {
              field.handleChange(event.target.value);
            }}
          />
          {size === "lg" && invalid ? (
            <AlertCircle
              aria-hidden
              className="text-destructive pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2"
            />
          ) : null}
        </div>
      )}
      {/* An error takes the place of the help. */}
      {unfit ? <FieldError className={hintClass} errors={field.state.meta.errors} /> : null}
      {!unfit && error !== undefined ? <FieldError className={hintClass}>{error}</FieldError> : null}
      {!invalid && description ? <FieldDescription className={hintClass}>{description}</FieldDescription> : null}
    </Field>
  );
}
