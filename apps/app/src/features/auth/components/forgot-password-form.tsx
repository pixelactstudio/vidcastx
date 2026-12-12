import { useState } from "react";
import { Link } from "@tanstack/react-router";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { requestPasswordReset } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { ForgotPasswordSchema } from "#app/features/auth/validator/auth-schema";

const BACK_TO_SIGN_IN = (
  <Link to="/sign-in" className="underline underline-offset-4">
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
        title="Check your email"
        description={`If ${sentTo} has an account, we sent a link to choose a new password. It works for one hour.`}
        footer={BACK_TO_SIGN_IN}
      >
        <p className="text-muted-foreground text-sm">
          Nothing arrived? Check your spam folder, or ask whoever runs this server whether email is set up.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      description="Enter your email and we will send you a link to choose a new one."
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
          <form.SubmitButton pendingLabel="Sending...">Send reset link</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
