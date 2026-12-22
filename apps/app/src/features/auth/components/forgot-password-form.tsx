import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Key01, Mail01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { requestPasswordReset } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { ForgotPasswordSchema } from "#app/features/auth/validator/auth-schema";

const BACK_TO_SIGN_IN = (
  <Link to="/sign-in" className={AUTH_LINK}>
    Back to sign in
  </Link>
);

export function ForgotPasswordForm({ captcha }: { captcha: CaptchaConfig | null }) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { email: "" },
    validators: { onSubmit: ForgotPasswordSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (captcha && !answer.token) {
        setSubmitError(CAPTCHA_MISSING);
        return;
      }
      const result = await requestPasswordReset(value.email, answer.token);
      if (captcha) answer.renew();
      if (result.ok) setSentTo(value.email);
      else setSubmitError(result.message);
    },
  });

  if (sentTo) {
    return (
      <AuthLayout
        icon={Mail01}
        title="Check your email"
        description={`If an account uses ${sentTo}, a reset link is on its way. It works for one hour.`}
        footer={
          <span className="flex flex-col gap-3">
            <span>
              Didn’t get it? Check your spam folder, or{" "}
              <button
                type="button"
                className={AUTH_LINK}
                onClick={() => {
                  setSentTo(null);
                }}
              >
                send again
              </button>
            </span>
            {BACK_TO_SIGN_IN}
          </span>
        }
      >
        {/* A bare mailto: opens the person's mail app without knowing which one it is. */}
        <a href="mailto:" className={buttonVariants({ size: "lg" })}>
          Open email app
        </a>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={Key01}
      title="Forgot your password?"
      description="Enter the email you sign in with and we’ll send you a reset link."
      footer={BACK_TO_SIGN_IN}
    >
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
            <field.TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" autoFocus />
          )}
        </form.AppField>
        {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
        <FormError message={submitError} />
        <form.AppForm>
          <form.SubmitButton size="lg" pendingLabel="Sending...">
            Send reset link
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
