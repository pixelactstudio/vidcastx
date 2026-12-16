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
        "border-input focus-within:border-ring focus-within:ring-ring/50 dark:bg-input/30 flex h-8 w-full items-stretch border bg-transparent transition-colors focus-within:ring-1 data-disabled:opacity-50",
        invalid && "border-destructive",
        className,
      )}
    >
      <PasswordInputControl
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={onBlur}
        className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent px-2.5 text-xs outline-none"
      />
      <PasswordInputToggle
        aria-label="Show password"
        className="text-muted-foreground hover:text-foreground flex w-8 shrink-0 items-center justify-center outline-none focus-visible:ring-1"
      >
        {(state) => (
          <HugeiconsIcon
            icon={state.visible ? ViewOffIcon : ViewIcon}
            strokeWidth={2}
            className="size-3.5"
            aria-hidden="true"
          />
        )}
      </PasswordInputToggle>
    </PasswordInput>
  );
}
