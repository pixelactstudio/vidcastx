import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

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
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { SignInSchema } from "#app/features/auth/validator/auth-schema";
import { safeRedirectPath } from "#app/lib/redirect";

export function SignInForm({
  redirectTo,
  socialProviders,
  captcha,
}: {
  redirectTo?: string;
  socialProviders: SocialProvider[];
  captcha: CaptchaConfig | null;
}) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { email: "", password: "" },
    validators: { onSubmit: SignInSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (captcha && !answer.token) {
        setSubmitError(CAPTCHA_MISSING);
        return;
      }
      const result = await signInWithEmail(value, redirectTo, answer.token);
      if (captcha) answer.renew();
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
      description="Welcome back to Vidcastx."
      footer={
        <>
          No account yet?{" "}
          <Link to="/sign-up" search={{ redirect: redirectTo }} className="underline underline-offset-4">
            Sign up
          </Link>
        </>
      }
    >
      {socialProviders.length > 0 && (
        <>
          <SocialButtons providers={socialProviders} redirectTo={redirectTo} />
          <OrDivider />
        </>
      )}
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="email">
          {(field) => <field.TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" />}
        </form.AppField>
        <form.AppField name="password">
          {(field) => <field.TextField label="Password" type="password" autoComplete="current-password" />}
        </form.AppField>
        <Link
          to="/forgot-password"
          className="text-muted-foreground -mt-2 self-end text-xs underline underline-offset-4"
        >
          Forgot your password?
        </Link>
        {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
        <FormError message={submitError} />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Signing in...">Sign in</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
