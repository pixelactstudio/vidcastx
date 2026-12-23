import { useId } from "react";

import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { PasswordField } from "@vidcastx/ui/sdk/password-field";

/** A labelled password with its show toggle; an error takes the place of the help. */
export function PasswordRow({
  label,
  value,
  error,
  help,
  autoComplete = "current-password",
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  error?: string | null | undefined;
  help?: string;
  autoComplete?: "current-password" | "new-password";
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  const id = useId();
  const invalid = error !== undefined && error !== null;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <PasswordField
        id={id}
        autoComplete={autoComplete}
        value={value}
        invalid={invalid}
        onValueChange={onChange}
        onBlur={onBlur}
      />
      {invalid ? <FieldError>{error}</FieldError> : help ? <FieldDescription>{help}</FieldDescription> : null}
    </Field>
  );
}
