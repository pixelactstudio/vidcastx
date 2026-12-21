import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { signInWithEmail } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { CheckEmail } from "#app/features/auth/components/check-email";
import { OrDivider } from "#app/features/auth/components/or-divider";
import { SocialButtons } from "#app/features/auth/components/social-buttons";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { SignInSchema } from "#app/features/auth/validator/auth-schema";
import { safeRedirectPath } from "#app/lib/redirect";

export function SignInForm({
  redirectTo,
  socialProviders,
  captcha,
  passwordEnabled = true,
}: {
  redirectTo?: string;
  socialProviders: SocialProvider[];
  captcha: CaptchaConfig | null;
  /** False when the server signs in with OAuth only (`PASSWORD_SIGN_IN_ENABLED=false`). */
  passwordEnabled?: boolean;
}) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { email: "", password: "", rememberMe: true },
    validators: { onSubmit: SignInSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (captcha && !answer.token) {
        setSubmitError(CAPTCHA_MISSING);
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
      setSubmitError(result.message);
    },
  });

  if (unverifiedEmail) return <CheckEmail email={unverifiedEmail} />;

  return (
    <AuthLayout
      title="Sign in"
      description="Welcome back to your video library."
      footer={
        <>
          No account yet?{" "}
          <Link to="/sign-up" search={{ redirect: redirectTo }} className={AUTH_LINK}>
            Sign up
          </Link>
        </>
      }
    >
      {socialProviders.length > 0 && (
        <>
          <SocialButtons providers={socialProviders} redirectTo={redirectTo} />
          {passwordEnabled ? <OrDivider /> : null}
        </>
      )}
      {passwordEnabled ? null : (
        <p className="text-muted-foreground text-sm">This server signs in with the providers above only.</p>
      )}
      {passwordEnabled ? (
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="email">
            {(field) => (
              <field.TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(field) => <field.TextField label="Password" type="password" autoComplete="current-password" />}
          </form.AppField>
          <div className="flex items-center justify-between gap-3">
            <form.Field name="rememberMe">
              {(field) => (
                <Field orientation="horizontal">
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
            <Link to="/forgot-password" className={cn(AUTH_LINK, "shrink-0 text-sm")}>
              Forgot password?
            </Link>
          </div>
          {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
          <FormError message={submitError} />
          <form.AppForm>
            <form.SubmitButton size="lg" pendingLabel="Signing in...">
              Sign in
            </form.SubmitButton>
          </form.AppForm>
        </form>
      ) : null}
    </AuthLayout>
  );
}
