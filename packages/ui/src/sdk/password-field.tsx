import { PasswordInput, PasswordInputControl, PasswordInputToggle } from "@ui-sdk/react/password-input";
import { AlertCircle, Eye, EyeOff } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

interface PasswordFieldProps {
  /** The input's id, so a `<label htmlFor>` names it. */
  id?: string;
  name?: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  /** `current-password`, `new-password`, or `off` for a password that is not an account's. */
  autoComplete?: string;
  autoFocus?: boolean;
  placeholder?: string;
  /** `lg` is the 44px field of the pages before sign-in. */
  size?: "default" | "lg";
  invalid?: boolean;
  disabled?: boolean;
  "aria-describedby"?: string;
  className?: string;
}

/** A password input with a show/hide toggle (UI SDK Password Input), hidden again when its form submits. */
export function PasswordField({
  id,
  name,
  value,
  onValueChange,
  onBlur,
  autoComplete = "current-password",
  autoFocus,
  placeholder,
  size = "default",
  invalid = false,
  disabled,
  "aria-describedby": describedBy,
  className,
}: PasswordFieldProps) {
  return (
    <PasswordInput
      name={name}
      value={value}
      autoComplete={autoComplete}
      disabled={disabled}
      onValueChange={(next) => {
        onValueChange(next);
      }}
      className={cn(
        "border-input bg-background focus-within:border-brand focus-within:ring-brand flex h-9 w-full items-stretch rounded-md border shadow-xs transition-[color,box-shadow,border-color] focus-within:ring-1 focus-within:ring-inset data-disabled:opacity-50",
        size === "lg" && "h-11",
        invalid && "border-invalid focus-within:border-invalid focus-within:ring-invalid",
        className,
      )}
    >
      <PasswordInputControl
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={onBlur}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the page decides, for a dialog or a page with this one field
        autoFocus={autoFocus}
        placeholder={placeholder}
        className={cn(
          "placeholder:text-placeholder min-w-0 flex-1 bg-transparent px-2.75 text-sm outline-none",
          size === "lg" && "px-3.25 text-base",
        )}
      />
      {size === "lg" && invalid ? (
        <AlertCircle aria-hidden className="text-destructive size-4 shrink-0 self-center" />
      ) : null}
      <PasswordInputToggle
        aria-label="Show password"
        className={cn(
          "text-icon hover:text-muted-foreground focus-visible:ring-ring relative flex w-9 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-inset",
          size === "lg" && "w-11",
        )}
      >
        {(state) => (state.visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />)}
      </PasswordInputToggle>
    </PasswordInput>
  );
}
