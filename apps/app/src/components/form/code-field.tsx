import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@vidcastx/ui/components/input-otp";

import { useFieldContext } from "#app/components/form/form-context";

const DIGITS = 6;

/** The 6-digit code of an authenticator app, one box per digit, bound to the surrounding form field. */
export function CodeField({
  label,
  hideLabel = false,
  autoFocus = true,
  error,
}: {
  label: string;
  hideLabel?: boolean;
  autoFocus?: boolean;
  /** What the server said about the code. */
  error?: string | null;
}) {
  const field = useFieldContext<string>();
  const invalid = Boolean(error) || (field.state.meta.isTouched && !field.state.meta.isValid);

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={field.name} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </FieldLabel>
      <InputOTP
        id={field.name}
        name={field.name}
        maxLength={DIGITS}
        inputMode="numeric"
        pattern="^[0-9]+$"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        aria-invalid={invalid}
        value={field.state.value}
        onChange={field.handleChange}
        onBlur={field.handleBlur}
      >
        <InputOTPGroup>
          {Array.from({ length: DIGITS }, (_, index) => (
            <InputOTPSlot key={index} index={index} aria-invalid={invalid} className="aria-invalid:text-destructive" />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {invalid ? <FieldError errors={error ? [{ message: error }] : field.state.meta.errors} /> : null}
    </Field>
  );
}
