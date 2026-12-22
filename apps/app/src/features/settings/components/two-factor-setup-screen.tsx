import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { CheckVerified01, ShieldTick } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";

import type { TwoFactorSetup } from "#app/features/settings/api/account-mutations";
import { CopyField } from "#app/components/copy-field";
import { useAppForm } from "#app/components/form/use-app-form";
import { AUTH_LINK, AuthLayout, signOut } from "#app/features/auth";
import { useConfirmTwoFactor, useStartTwoFactor } from "#app/features/settings/api/account-mutations";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { BackupCodes, PasswordForm } from "#app/features/settings/components/two-factor-section";
import { totpSecret } from "#app/features/settings/utils/totp";
import { TotpCodeSchema } from "#app/features/settings/validator/settings-schema";

function SignOutLink() {
  const router = useRouter();

  async function leave() {
    const result = await signOut();
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
      return;
    }
    await router.invalidate();
    router.history.push("/sign-in");
  }

  return (
    <>
      Not now?{" "}
      <button
        type="button"
        className={AUTH_LINK}
        onClick={() => {
          void leave();
        }}
      >
        Sign out
      </button>
    </>
  );
}

/** The key to add to the app, then the code that proves it was added. */
function ConfirmStep({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
  const confirm = useConfirmTwoFactor();
  const form = useAppForm({
    defaultValues: { code: "" },
    validators: { onSubmit: TotpCodeSchema },
    onSubmit: async ({ value }) => {
      try {
        await confirm.mutateAsync(value.code.trim());
        onDone();
      } catch (error) {
        // The mutation already showed a toast.
        console.error("two-factor verification failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex flex-col gap-3 border-b pb-5 text-sm">
        <p className="text-foreground font-semibold">1. Add the key to your app</p>
        <p className="text-muted-foreground">
          1Password, Google Authenticator, Authy or any TOTP app. On this device, you can{" "}
          <a href={setup.totpURI} className={AUTH_LINK}>
            open it in the app
          </a>
          .
        </p>
        <CopyField id="totp-secret" label="Setup key" value={totpSecret(setup.totpURI)} />
      </div>
      <form.AppField name="code">{(field) => <field.CodeField label="2. Enter the code it shows" />}</form.AppField>
      <form.AppForm>
        <form.SubmitButton size="lg" pendingLabel="Checking...">
          Turn on two-factor
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** The codes, once, and a promise that they are kept before going on. */
function SaveCodesStep({ codes }: { codes: string[] }) {
  const router = useRouter();
  const savedId = useId();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <BackupCodes codes={codes} />
      <Field orientation="horizontal">
        <Checkbox
          id={savedId}
          checked={saved}
          onCheckedChange={(checked) => {
            setSaved(checked);
          }}
        />
        <FieldLabel htmlFor={savedId}>I have saved my backup codes</FieldLabel>
      </Field>
      <Button
        size="lg"
        disabled={!saved}
        onClick={() => {
          router.history.push("/home");
        }}
      >
        Continue to Vidcastx
      </Button>
    </>
  );
}

/**
 * Two-factor setup on its own, for someone whose organization requires it and who cannot open the app
 * until it is on (DATA-09): confirm the password, add the key, save the backup codes.
 */
export function TwoFactorSetupScreen({ userId, enabled }: { userId: string; enabled: boolean }) {
  const accounts = useQuery(accountsQueryOptions(userId));
  const start = useStartTwoFactor();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const router = useRouter();

  if (setup && confirmed) {
    return (
      <AuthLayout
        icon={CheckVerified01}
        title="Save your backup codes"
        description="Each code works once, if you can’t reach your authenticator app. We won’t show them again."
      >
        <SaveCodesStep codes={setup.backupCodes} />
      </AuthLayout>
    );
  }

  if (enabled && !setup) {
    return (
      <AuthLayout
        icon={ShieldTick}
        title="Two-factor is on"
        description="Your account already asks for a second step."
      >
        <Button
          size="lg"
          onClick={() => {
            router.history.push("/home");
          }}
        >
          Continue to Vidcastx
        </Button>
      </AuthLayout>
    );
  }

  const hasPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;
  return (
    <AuthLayout
      icon={ShieldTick}
      title="Set up two-factor"
      description="Your organization asks every member to confirm sign-ins with an authenticator app."
      footer={<SignOutLink />}
    >
      {setup ? (
        <ConfirmStep
          setup={setup}
          onDone={() => {
            setConfirmed(true);
          }}
        />
      ) : (
        <PasswordForm
          hasPassword={hasPassword}
          label="Set up two-factor"
          pendingLabel="Starting..."
          onConfirm={async (password) => {
            setSetup(await start.mutateAsync(password));
          }}
        />
      )}
    </AuthLayout>
  );
}
