import { useState } from "react";
import { RefreshCw01, ShieldTick } from "@untitledui/icons";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";

import type { TwoFactorSetup } from "#app/features/settings/api/account-mutations";
import { BackupCodes } from "#app/components/backup-codes";
import { CopyButton } from "#app/components/copy-button";
import { useAppForm } from "#app/components/form/use-app-form";
import { TwoFactorSteps } from "#app/components/two-factor-steps";
import {
  useConfirmTwoFactor,
  useDisableTwoFactor,
  useRegenerateBackupCodes,
  useStartTwoFactor,
} from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { TotpCodeSchema, TwoFactorPasswordSchema } from "#app/features/settings/validator/settings-schema";

interface TwoFactorSectionProps {
  enabled: boolean;
  /** Whether the account has a password to confirm changes with; provider-only accounts have none. */
  hasPassword: boolean;
}

/** Asks for the password (when the account has one), then runs `onConfirm` with it. */
export function PasswordForm({
  hasPassword,
  label,
  pendingLabel,
  destructive = false,
  onConfirm,
}: {
  hasPassword: boolean;
  label: string;
  pendingLabel: string;
  destructive?: boolean;
  onConfirm: (password: string) => Promise<unknown>;
}) {
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: TwoFactorPasswordSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await onConfirm(value.password);
        formApi.reset({ password: "" });
      } catch (error) {
        // The mutation already logged it and showed a toast (a wrong password, usually).
        console.error(`${label} failed`, error);
      }
    },
  });
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {hasPassword ? (
        <div className="flex-1">
          <form.AppField name="password">
            {(field) => <field.TextField label="Account password" type="password" autoComplete="current-password" />}
          </form.AppField>
        </div>
      ) : null}
      <form.AppForm>
        <form.SubmitButton pendingLabel={pendingLabel} variant={destructive ? "destructive" : "default"}>
          {label}
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** Step two of setup: add the key to the app, then prove it with a code. */
function VerifySetup({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
  const confirm = useConfirmTwoFactor();
  const form = useAppForm({
    defaultValues: { code: "" },
    validators: { onSubmit: TotpCodeSchema },
    onSubmit: async ({ value }) => {
      try {
        await confirm.mutateAsync(value.code.trim());
        onDone();
      } catch (error) {
        console.error("two-factor verification failed", error);
      }
    },
  });
  return (
    <TwoFactorSteps totpURI={setup.totpURI} backupCodes={setup.backupCodes}>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className="flex-1">
          <form.AppField name="code">
            {(field) => <field.TextField label="Code from the app" autoComplete="one-time-code" />}
          </form.AppField>
        </div>
        <form.AppForm>
          <form.SubmitButton pendingLabel="Checking...">Turn on</form.SubmitButton>
        </form.AppForm>
      </form>
    </TwoFactorSteps>
  );
}

/** New backup codes: the password first, then the codes, which are shown this once. */
function BackupCodesDialog({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  const regenerate = useRegenerateBackupCodes();
  const [codes, setCodes] = useState<string[] | null>(null);
  const change = (next: boolean) => {
    if (!next) setCodes(null);
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New backup codes</DialogTitle>
          <DialogDescription>
            Each code signs you in once if you lose your phone. The old codes stop working.
          </DialogDescription>
        </DialogHeader>
        {codes ? (
          <>
            <BackupCodes codes={codes} />
            <CopyButton value={codes.join("\n")} label="Copy codes" />
            <Button
              className="self-end"
              onClick={() => {
                change(false);
              }}
            >
              I have saved them
            </Button>
          </>
        ) : (
          <PasswordForm
            hasPassword={hasPassword}
            label="Create codes"
            pendingLabel="Creating..."
            onConfirm={async (password) => {
              setCodes(await regenerate.mutateAsync(password));
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TurnOffDialog({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  const disable = useDisableTwoFactor();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Turn off two-factor?</DialogTitle>
          <DialogDescription>
            Sign-in goes back to your password only. Some organizations require it before you can open them.
          </DialogDescription>
        </DialogHeader>
        <PasswordForm
          hasPassword={hasPassword}
          label="Turn off two-factor"
          pendingLabel="Turning off..."
          destructive
          onConfirm={async (password) => {
            await disable.mutateAsync(password);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Two-factor sign-in with an authenticator app and backup codes (DATA-09). */
export function TwoFactorSection({ enabled, hasPassword }: TwoFactorSectionProps) {
  const start = useStartTwoFactor();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [dialog, setDialog] = useState<"codes" | "off" | null>(null);

  return (
    <SettingsSection
      title="Two-factor authentication"
      description="After your password, sign-in asks for a code from an authenticator app on your phone."
      footer={enabled ? undefined : <SectionHint>Some organizations require it before you can open them.</SectionHint>}
    >
      {!enabled && setup === null ? (
        <PasswordForm
          hasPassword={hasPassword}
          label="Set up two-factor"
          pendingLabel="Starting..."
          onConfirm={async (password) => {
            setSetup(await start.mutateAsync(password));
          }}
        />
      ) : null}
      {!enabled && setup !== null ? (
        <VerifySetup
          setup={setup}
          onDone={() => {
            setSetup(null);
          }}
        />
      ) : null}
      {enabled ? (
        <>
          <Alert variant="success">
            <ShieldTick />
            <AlertTitle>Two-factor is on</AlertTitle>
            <AlertDescription>Lost your phone? Sign in with a backup code.</AlertDescription>
          </Alert>
          <div className="flex flex-wrap justify-between gap-3">
            <Button
              variant="outline"
              onClick={() => {
                setDialog("codes");
              }}
            >
              <RefreshCw01 />
              New backup codes
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => {
                setDialog("off");
              }}
            >
              Turn off two-factor
            </Button>
          </div>
        </>
      ) : null}
      <BackupCodesDialog
        open={dialog === "codes"}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        hasPassword={hasPassword}
      />
      <TurnOffDialog
        open={enabled && dialog === "off"}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        hasPassword={hasPassword}
      />
    </SettingsSection>
  );
}
