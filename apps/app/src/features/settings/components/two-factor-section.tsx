import { useState } from "react";
import { Download } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";

import type { TwoFactorSetup } from "#app/features/settings/api/account-mutations";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { useAppForm } from "#app/components/form/use-app-form";
import {
  useConfirmTwoFactor,
  useDisableTwoFactor,
  useRegenerateBackupCodes,
  useStartTwoFactor,
} from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { totpSecret } from "#app/features/settings/utils/totp";
import { TotpCodeSchema, TwoFactorPasswordSchema } from "#app/features/settings/validator/settings-schema";

interface TwoFactorSectionProps {
  enabled: boolean;
  /** Whether the account has a password to confirm changes with; provider-only accounts have none. */
  hasPassword: boolean;
}

/** The one-time backup codes, shown once: each signs in once when the phone is not at hand. */
export function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="flex flex-col gap-3">
      <ul
        className="bg-secondary text-foreground grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-5 text-center font-mono text-sm font-medium"
        aria-label="Backup codes"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex gap-3 *:flex-1">
        <a
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(`${codes.join("\n")}\n`)}`}
          download="vidcastx-backup-codes.txt"
          className={buttonVariants({ variant: "outline" })}
        >
          <Download />
          Download
        </a>
        <CopyButton value={codes.join("\n")} size="default" />
      </div>
      <p className="text-muted-foreground text-xs">
        Keep them somewhere safe. Each works once, and they are not shown again.
      </p>
    </div>
  );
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
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Add this key to an authenticator app (1Password, Google Authenticator, Authy…), or{" "}
        <a href={setup.totpURI} className="underline underline-offset-4">
          open it in the app on this device
        </a>
        .
      </p>
      <CopyField id="totp-secret" label="Setup key" value={totpSecret(setup.totpURI)} />
      <BackupCodes codes={setup.backupCodes} />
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
    </div>
  );
}

/** Two-factor sign-in with an authenticator app and backup codes (DATA-09). */
export function TwoFactorSection({ enabled, hasPassword }: TwoFactorSectionProps) {
  const start = useStartTwoFactor();
  const regenerate = useRegenerateBackupCodes();
  const disable = useDisableTwoFactor();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [turningOff, setTurningOff] = useState(false);

  return (
    <SettingsSection
      title="Two-factor authentication"
      description="After your password, sign-in asks for a code from an authenticator app on your phone."
      footer={
        <SectionHint>
          {enabled ? <Badge variant="secondary">On</Badge> : <Badge variant="outline">Off</Badge>}{" "}
          {enabled
            ? "Lost your phone? Sign in with a backup code."
            : "Some organizations require it before you can open them."}
        </SectionHint>
      }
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
        <div className="flex flex-col gap-4">
          {newCodes ? <BackupCodes codes={newCodes} /> : null}
          <PasswordForm
            hasPassword={hasPassword}
            label="New backup codes"
            pendingLabel="Creating..."
            onConfirm={async (password) => {
              setNewCodes(await regenerate.mutateAsync(password));
            }}
          />
          {turningOff ? (
            <PasswordForm
              hasPassword={hasPassword}
              label="Turn off two-factor"
              pendingLabel="Turning off..."
              destructive
              onConfirm={async (password) => {
                await disable.mutateAsync(password);
                setTurningOff(false);
                setNewCodes(null);
              }}
            />
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => {
                setTurningOff(true);
              }}
            >
              Turn off two-factor…
            </Button>
          )}
        </div>
      ) : null}
    </SettingsSection>
  );
}
