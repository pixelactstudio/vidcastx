import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { useDisableTwoFactor } from "#app/features/settings/api/account-mutations";
import { PasswordPrompt } from "#app/features/settings/components/account/password-prompt";
import { authErrorMessage } from "#app/features/settings/utils/auth-errors";

export function TurnOffTwoFactorDialog({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  const disable = useDisableTwoFactor();
  const change = (next: boolean) => {
    if (!next) disable.reset();
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Turn off two-factor authentication?</DialogTitle>
          <DialogDescription>
            Your password alone is then enough to sign in. An organization that asks for two-factor stays closed to you
            until you set it up again.
          </DialogDescription>
        </DialogHeader>
        <PasswordPrompt
          confirmLabel="Turn off"
          destructive
          hasPassword={hasPassword}
          pending={disable.isPending}
          error={disable.error ? authErrorMessage(disable.error) : null}
          onEdit={disable.reset}
          onConfirm={(password) => {
            disable.mutate(password, {
              onSuccess: () => {
                change(false);
              },
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
