import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@vidcastx/ui/components/input-otp";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";

import { useFieldContext } from "#app/components/form/form-context";

const DIGITS = 6;
const HALF = DIGITS / 2;

/** The 6-digit code of an authenticator app, one box per digit, bound to the surrounding form field. */
export function CodeField({ label, hideLabel = false }: { label: string; hideLabel?: boolean }) {
  const field = useFieldContext<string>();
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
  const slots = (from: number) =>
    Array.from({ length: HALF }, (_, index) => (
      <InputOTPSlot key={from + index} index={from + index} aria-invalid={invalid} />
    ));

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
        containerClassName="gap-2"
      >
        <InputOTPGroup>{slots(0)}</InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>{slots(HALF)}</InputOTPGroup>
      </InputOTP>
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  );
}
