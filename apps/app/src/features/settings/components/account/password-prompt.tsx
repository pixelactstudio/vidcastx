import { Button } from "@vidcastx/ui/components/button";
import { DialogFooter } from "@vidcastx/ui/components/dialog";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { PasswordRow } from "#app/features/settings/components/account/password-row";

export interface PasswordPromptProps {
  confirmLabel: string;
  destructive?: boolean;
  /** An account that signs in with a provider only confirms without one. */
  hasPassword: boolean;
  pending: boolean;
  /** What the server said about the last try. */
  error: string | null;
  /** Forgets that answer once the password is changed. */
  onEdit: () => void;
  onConfirm: (password: string) => void;
}

/** The password before a change to two-factor sign-in, with the dialog's buttons. */
export function PasswordPrompt({
  confirmLabel,
  destructive = false,
  hasPassword,
  pending,
  error,
  onEdit,
  onConfirm,
}: PasswordPromptProps) {
  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) => {
      onConfirm(value.password);
    },
  });
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {hasPassword ? (
        <form.Field name="password">
          {(field) => (
            <PasswordRow
              label="Your password"
              value={field.state.value}
              error={error}
              onChange={(value) => {
                onEdit();
                field.handleChange(value);
              }}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
      ) : error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
          {pending ? <Spinner /> : null}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
