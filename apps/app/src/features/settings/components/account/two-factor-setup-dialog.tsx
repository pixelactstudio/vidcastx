import type { TwoFactorSetup } from "#app/features/settings/api/account-mutations";
import { useState } from "react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { TwoFactorSteps } from "#app/components/two-factor-steps";
import { useConfirmTwoFactor, useStartTwoFactor } from "#app/features/settings/api/account-mutations";
import { PasswordPrompt } from "#app/features/settings/components/account/password-prompt";
import { authErrorMessage } from "#app/features/settings/utils/auth-errors";
import { TotpCodeSchema } from "#app/features/settings/validator/settings-schema";

/** Steps one and two to read, then the code from the app, which turns two-factor on. */
function Steps({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
  const confirm = useConfirmTwoFactor({ inline: true });
  const form = useAppForm({
    defaultValues: { code: "" },
    validators: { onSubmit: TotpCodeSchema },
    onSubmit: async ({ value }) => {
      try {
        await confirm.mutateAsync(value.code.trim());
        onDone();
      } catch (error) {
        // The mutation already logged it; what the server said shows under the code.
        console.error("two-factor verification failed", error);
      }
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
      <DialogBody>
        <TwoFactorSteps totpURI={setup.totpURI} backupCodes={setup.backupCodes}>
          <section className="flex flex-col gap-3">
            <h3 className="text-foreground text-sm font-semibold">3. Enter the code from the app</h3>
            <form.AppField name="code" listeners={{ onChange: confirm.reset }}>
              {(field) => (
                <field.CodeField
                  label="Code from the app"
                  hideLabel
                  // The QR code comes first: focus must not scroll past it.
                  autoFocus={false}
                  error={confirm.error ? authErrorMessage(confirm.error) : null}
                />
              )}
            </form.AppField>
          </section>
        </TwoFactorSteps>
      </DialogBody>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Checking...">Turn on</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

export function TwoFactorSetupDialog({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  const start = useStartTwoFactor({ inline: true });
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const change = (next: boolean) => {
    if (!next) {
      setSetup(null);
      start.reset();
    }
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent size={setup ? "default" : "sm"}>
        <DialogHeader>
          <DialogTitle>Set up two-factor authentication</DialogTitle>
          <DialogDescription>
            {setup
              ? "From then on, sign-in asks for a code from the app after your password."
              : hasPassword
                ? "Enter your password first."
                : "Next comes the key for your authenticator app."}
          </DialogDescription>
        </DialogHeader>
        {setup ? (
          <Steps
            setup={setup}
            onDone={() => {
              change(false);
            }}
          />
        ) : (
          <PasswordPrompt
            confirmLabel="Continue"
            hasPassword={hasPassword}
            pending={start.isPending}
            error={start.error ? authErrorMessage(start.error) : null}
            onEdit={start.reset}
            onConfirm={(password) => {
              start.mutate(password, { onSuccess: setSetup });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
