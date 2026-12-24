import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice, OrDivider, QUIET_LINK, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { env } from "#app/env";
import { signInWithEmail } from "#app/features/auth/api/auth-actions";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { CheckEmail } from "#app/features/auth/components/check-email";
import { SocialButtons } from "#app/features/auth/components/social-buttons";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { SignInSchema } from "#app/features/auth/validator/auth-schema";
import { errorNotice } from "#app/lib/error-notice";
import { safeRedirectPath } from "#app/lib/redirect";

export function SignInForm({
  redirectTo,
  socialProviders,
  captcha,
  passwordEnabled = true,
  failedProvider,
}: {
  redirectTo?: string;
  socialProviders: SocialProvider[];
  captcha: CaptchaConfig | null;
  /** False when the server signs in with OAuth only (`PASSWORD_SIGN_IN_ENABLED=false`). */
  passwordEnabled?: boolean;
  /** The provider that just refused this sign-in. */
  failedProvider?: SocialProvider;
}) {
  const router = useRouter();
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { email: "", password: "", rememberMe: true },
    validators: { onSubmit: SignInSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      if (captcha && !answer.token) {
        setRefusal({ title: CAPTCHA_MISSING });
        return;
      }
      const result = await signInWithEmail(value, redirectTo, answer.token);
      if (captcha) answer.renew();
      if (result.ok && result.twoFactor) {
        await router.navigate({ to: "/two-factor", search: { redirect: redirectTo } });
        return;
      }
      if (result.ok) {
        await router.invalidate();
        router.history.push(safeRedirectPath(redirectTo));
        return;
      }
      if (result.emailNotVerified) {
        setUnverifiedEmail(value.email);
        return;
      }
      setRefusal(errorNotice(result));
    },
  });

  if (unverifiedEmail) return <CheckEmail email={unverifiedEmail} />;

  return (
    <SignedOutPage
      title="Sign in"
      description={`Welcome back to ${env.VITE_PRODUCT_NAME}.`}
      foot={
        <>
          No account yet?{" "}
          <Link to="/sign-up" search={{ redirect: redirectTo }} className={TEXT_LINK}>
            Sign up
          </Link>
        </>
      }
    >
      {socialProviders.length > 0 && (
        <SocialButtons
          providers={socialProviders}
          redirectTo={redirectTo}
          passwordEnabled={passwordEnabled}
          failed={failedProvider}
        />
      )}
      {socialProviders.length > 0 && passwordEnabled ? <OrDivider /> : null}
      {passwordEnabled ? (
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="email">
            {(field) => (
              <field.TextField
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                size="lg"
              />
            )}
          </form.AppField>
          <div className="flex flex-col gap-3">
            <form.AppField name="password">
              {(field) => (
                <field.TextField label="Password" type="password" autoComplete="current-password" size="lg" />
              )}
            </form.AppField>
            <div className="flex items-center justify-between gap-3">
              <form.Field name="rememberMe">
                {(field) => (
                  <Field orientation="horizontal" className="w-auto">
                    <Checkbox
                      id="remember-me"
                      checked={field.state.value}
                      onCheckedChange={(checked) => {
                        field.handleChange(checked);
                      }}
                    />
                    <FieldLabel htmlFor="remember-me">Keep me signed in</FieldLabel>
                  </Field>
                )}
              </form.Field>
              <Link to="/forgot-password" className={QUIET_LINK}>
                Forgot your password?
              </Link>
            </div>
          </div>
          {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
          <FormNotice notice={refusal} />
          <form.AppForm>
            <form.SubmitButton size="lg" pendingLabel="Signing in...">
              Sign in
            </form.SubmitButton>
          </form.AppForm>
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">This server signs in with the providers above only.</p>
      )}
    </SignedOutPage>
  );
}
