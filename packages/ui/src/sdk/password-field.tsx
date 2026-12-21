import { ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { PasswordInput, PasswordInputControl, PasswordInputToggle } from "@ui-sdk/react/password-input";

import { cn } from "@vidcastx/ui/lib/utils";

interface PasswordFieldProps {
  /** The input's id, so a `<label htmlFor>` names it. */
  id?: string;
  name?: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  autoComplete?: "current-password" | "new-password";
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
        "border-input bg-background focus-within:border-ring focus-within:ring-ring/20 flex h-9 w-full items-stretch rounded-md border shadow-xs transition-[color,box-shadow,border-color] focus-within:ring-4 data-disabled:opacity-50",
        invalid && "border-destructive",
        className,
      )}
    >
      <PasswordInputControl
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={onBlur}
        className="placeholder:text-placeholder min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
      />
      <PasswordInputToggle
        aria-label="Show password"
        className="text-muted-foreground hover:text-foreground flex w-9 shrink-0 items-center justify-center outline-none focus-visible:ring-1"
      >
        {(state) => (
          <HugeiconsIcon
            icon={state.visible ? ViewOffIcon : ViewIcon}
            strokeWidth={2}
            className="size-4"
            aria-hidden="true"
          />
        )}
      </PasswordInputToggle>
    </PasswordInput>
  );
}
