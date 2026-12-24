import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { ShieldTick } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { TwoFactorSetup } from "#app/features/settings/api/account-mutations";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { TwoFactorSteps } from "#app/components/two-factor-steps";
import { env } from "#app/env";
import { useConfirmTwoFactor, useStartTwoFactor } from "#app/features/settings/api/account-mutations";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { authErrorMessage } from "#app/features/settings/utils/auth-errors";
import { TotpCodeSchema, TwoFactorPasswordSchema } from "#app/features/settings/validator/settings-schema";

/** Asks for the password (when the account has one), then gets the key and the backup codes. */
function StartStep({ hasPassword, onStarted }: { hasPassword: boolean; onStarted: (setup: TwoFactorSetup) => void }) {
  const start = useStartTwoFactor({ inline: true });
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: TwoFactorPasswordSchema },
    onSubmit: async ({ value }) => {
      try {
        onStarted(await start.mutateAsync(value.password));
      } catch (error) {
        // The mutation already logged it; what the server said shows above the button.
        console.error("two-factor setup failed to start", error);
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
      {hasPassword ? (
        <form.AppField name="password" listeners={{ onChange: start.reset }}>
          {(field) => (
            <field.TextField
              label="Account password"
              type="password"
              autoComplete="current-password"
              size="lg"
              autoFocus
            />
          )}
        </form.AppField>
      ) : null}
      <FormNotice notice={start.error ? { title: authErrorMessage(start.error) } : null} />
      <form.AppForm>
        <form.SubmitButton size="lg" pendingLabel="Starting...">
          Set up two-factor
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** The key and the backup codes to keep, then the code that proves the key was added. */
function ConfirmStep({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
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
      <TwoFactorSteps totpURI={setup.totpURI} backupCodes={setup.backupCodes} className="*:py-6">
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
          <form.AppForm>
            <form.SubmitButton size="lg" pendingLabel="Checking...">
              Turn on
            </form.SubmitButton>
          </form.AppForm>
        </section>
      </TwoFactorSteps>
    </form>
  );
}

/**
 * Two-factor setup on its own, for someone whose organization requires it and who cannot open the app
 * until it is on (DATA-09): confirm the password, add the key, keep the backup codes, type a code.
 */
export function TwoFactorSetupScreen({ userId, enabled }: { userId: string; enabled: boolean }) {
  const router = useRouter();
  const accounts = useQuery(accountsQueryOptions(userId));
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  if (confirmed || (enabled && !setup)) {
    return (
      <SignedOutPage
        icon={ShieldTick}
        title="Two-factor authentication is on"
        description="Every sign-in now asks for a code from your app. Lost your phone? Sign in with a backup code."
      >
        <Button
          size="lg"
          onClick={() => {
            router.history.push("/home");
          }}
        >
          Continue
        </Button>
      </SignedOutPage>
    );
  }

  const hasPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;

  function step() {
    if (setup) {
      return (
        <ConfirmStep
          setup={setup}
          onDone={() => {
            setConfirmed(true);
          }}
        />
      );
    }
    // Until the accounts are known, so is whether to ask for a password.
    if (accounts.isPending) return <Skeleton className="h-11 rounded-md" />;
    return <StartStep hasPassword={hasPassword} onStarted={setSetup} />;
  }

  return (
    <SignedOutPage
      title="Set up two-factor authentication"
      description="Your organization asks for a code from an authenticator app at every sign-in."
      foot={
        <Link to="/home" className={TEXT_LINK}>
          Back to {env.VITE_PRODUCT_NAME}
        </Link>
      }
    >
      {step()}
    </SignedOutPage>
  );
}
