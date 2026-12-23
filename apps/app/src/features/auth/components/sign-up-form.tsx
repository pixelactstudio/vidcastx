import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import type { SignUpMode } from "#app/features/auth/utils/auth-config";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { signUpWithEmail } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { CheckEmail } from "#app/features/auth/components/check-email";
import { OrDivider } from "#app/features/auth/components/or-divider";
import { SocialButtons } from "#app/features/auth/components/social-buttons";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { SignUpSchema } from "#app/features/auth/validator/auth-schema";
import { safeRedirectPath } from "#app/lib/redirect";

export function SignUpForm({
  redirectTo,
  socialProviders,
  captcha,
  signUpMode,
  passwordEnabled = true,
  allowedDomains = [],
}: {
  redirectTo?: string;
  socialProviders: SocialProvider[];
  captcha: CaptchaConfig | null;
  signUpMode: SignUpMode;
  /** False when the server signs in with OAuth only: no password form. */
  passwordEnabled?: boolean;
  /** The domains new accounts may use; empty: any (an invited address is always let in). */
  allowedDomains?: string[];
}) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: { onSubmit: SignUpSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (captcha && !answer.token) {
        setSubmitError(CAPTCHA_MISSING);
        return;
      }
      const result = await signUpWithEmail(value, redirectTo, answer.token);
      if (captcha) answer.renew();
      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }
      if (result.signedIn) {
        // Email verification is off on this server: the account is ready and signed in.
        await router.invalidate();
        router.history.push(safeRedirectPath(redirectTo));
        return;
      }
      setRegisteredEmail(value.email);
    },
  });

  if (registeredEmail) return <CheckEmail email={registeredEmail} />;

  return (
    <AuthLayout
      title="Create your account"
      description="Upload, transcode and share video from your own server."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/sign-in" search={{ redirect: redirectTo }} className={AUTH_LINK}>
            Sign in
          </Link>
        </>
      }
    >
      {signUpMode === "invite-only" && (
        <p className="bg-secondary text-muted-foreground rounded-lg border p-3 text-sm">
          This server only takes new accounts by invitation. Sign up with the email address your invitation was sent to.
        </p>
      )}
      {allowedDomains.length > 0 && (
        <p className="bg-secondary text-muted-foreground rounded-lg border p-3 text-sm">
          New accounts need an address at {allowedDomains.join(", ")}, unless you were invited.
        </p>
      )}
      {socialProviders.length > 0 && (
        <>
          <SocialButtons providers={socialProviders} redirectTo={redirectTo} />
          {passwordEnabled ? <OrDivider /> : null}
        </>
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
          <form.AppField name="name">{(field) => <field.TextField label="Name" autoComplete="name" />}</form.AppField>
          <form.AppField name="email">
            {(field) => (
              <field.TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="Password"
                type="password"
                autoComplete="new-password"
                description="Use 8 to 128 characters."
              />
            )}
          </form.AppField>
          {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
          <FormError message={submitError} />
          <form.AppForm>
            <form.SubmitButton size="lg" pendingLabel="Creating account...">
              Create account
            </form.SubmitButton>
          </form.AppForm>
        </form>
      ) : null}
    </AuthLayout>
  );
}
