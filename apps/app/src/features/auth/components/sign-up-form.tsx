import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import type { SignUpMode } from "#app/features/auth/utils/auth-config";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { Notice } from "#app/components/notice";
import { FormNotice, OrDivider, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { signUpWithEmail } from "#app/features/auth/api/auth-actions";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { CheckEmail } from "#app/features/auth/components/check-email";
import { SocialButtons } from "#app/features/auth/components/social-buttons";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { SignUpSchema } from "#app/features/auth/validator/auth-schema";
import { errorNotice } from "#app/lib/error-notice";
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
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: { onSubmit: SignUpSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      if (captcha && !answer.token) {
        setRefusal({ title: CAPTCHA_MISSING });
        return;
      }
      const result = await signUpWithEmail(value, redirectTo, answer.token);
      if (captcha) answer.renew();
      if (!result.ok) {
        setRefusal(errorNotice(result));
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
    <SignedOutPage
      title="Create your account"
      description="Next, you join or create an organization."
      foot={
        <>
          Already have an account?{" "}
          <Link to="/sign-in" search={{ redirect: redirectTo }} className={TEXT_LINK}>
            Sign in
          </Link>
        </>
      }
    >
      {signUpMode === "invite-only" && (
        <Notice title="Sign-up is by invitation only">Use the address that was invited.</Notice>
      )}
      {allowedDomains.length > 0 && (
        <Notice title={`Use your ${allowedDomains.join(" or ")} address`}>Other addresses need an invitation.</Notice>
      )}
      {socialProviders.length > 0 && (
        <SocialButtons providers={socialProviders} redirectTo={redirectTo} passwordEnabled={passwordEnabled} />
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
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" autoComplete="name" size="lg" />}
          </form.AppField>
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
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="Password"
                type="password"
                autoComplete="new-password"
                description="8 to 128 characters."
                size="lg"
              />
            )}
          </form.AppField>
          {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
          <FormNotice notice={refusal} />
          <form.AppForm>
            <form.SubmitButton size="lg" pendingLabel="Creating account...">
              Create account
            </form.SubmitButton>
          </form.AppForm>
        </form>
      ) : null}
    </SignedOutPage>
  );
}
