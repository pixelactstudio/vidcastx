import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@vidcastx/ui/components/input-otp";

import { useFieldContext } from "#app/components/form/form-context";

const DIGITS = 6;

/** The 6-digit code of an authenticator app, one box per digit, bound to the surrounding form field. */
export function CodeField({ label, hideLabel = false }: { label: string; hideLabel?: boolean }) {
  const field = useFieldContext<string>();
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid;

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
        autoFocus
        aria-invalid={invalid}
        value={field.state.value}
        onChange={field.handleChange}
        onBlur={field.handleBlur}
      >
        <InputOTPGroup>
          {Array.from({ length: DIGITS }, (_, index) => (
            <InputOTPSlot key={index} index={index} aria-invalid={invalid} />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  );
}
