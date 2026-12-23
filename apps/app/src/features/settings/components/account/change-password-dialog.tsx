import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { useChangePassword } from "#app/features/settings/api/account-mutations";
import { PasswordRow } from "#app/features/settings/components/account/password-row";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { authErrorMessage } from "#app/features/settings/utils/auth-errors";
import { ChangePasswordSchema } from "#app/features/settings/validator/settings-schema";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "", revokeOtherSessions: true };

const FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password", help: "8 to 128 characters." },
  { name: "confirmPassword", label: "New password again", autoComplete: "new-password" },
] as const;

function ChangePasswordForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const change = useChangePassword(userId);
  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: ChangePasswordSchema },
    onSubmit: async ({ value }) => {
      try {
        await change.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
          revokeOtherSessions: value.revokeOtherSessions,
        });
        onDone();
      } catch (error) {
        // The mutation already logged it; what the server said shows under the current password.
        console.error("password change failed", error);
      }
    },
  });
  const rejected = change.error ? authErrorMessage(change.error) : null;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {FIELDS.map((entry) => (
        <form.Field key={entry.name} name={entry.name}>
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <PasswordRow
                label={entry.label}
                autoComplete={entry.autoComplete}
                help={"help" in entry ? entry.help : undefined}
                value={field.state.value}
                error={
                  invalid ? field.state.meta.errors[0]?.message : entry.name === "currentPassword" ? rejected : null
                }
                onChange={(value) => {
                  change.reset();
                  field.handleChange(value);
                }}
                onBlur={field.handleBlur}
              />
            );
          }}
        </form.Field>
      ))}
      <form.Field name="revokeOtherSessions">
        {(field) => (
          <SwitchRow
            title="Sign out every other device"
            description="Anyone who knows the old password is out as well."
            checked={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={change.isPending}>
          {change.isPending ? <Spinner /> : null}
          Change password
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ChangePasswordDialog({
  open,
  onOpenChange,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Change your password</DialogTitle>
        </DialogHeader>
        <ChangePasswordForm
          userId={userId}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
