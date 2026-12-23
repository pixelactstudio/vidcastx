import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Mail01 } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice, QUIET_LINK, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { requestPasswordReset } from "#app/features/auth/api/auth-actions";
import { CaptchaWidget } from "#app/features/auth/components/captcha-widget";
import { useCaptchaAnswer } from "#app/features/auth/hooks/use-captcha-answer";
import { CAPTCHA_MISSING } from "#app/features/auth/utils/captcha";
import { ForgotPasswordSchema } from "#app/features/auth/validator/auth-schema";
import { errorNotice } from "#app/lib/error-notice";

const BACK_TO_SIGN_IN = (
  <Link to="/sign-in" className={TEXT_LINK}>
    Back to sign in
  </Link>
);

export function ForgotPasswordForm({ captcha }: { captcha: CaptchaConfig | null }) {
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const answer = useCaptchaAnswer();

  const form = useAppForm({
    defaultValues: { email: "" },
    validators: { onSubmit: ForgotPasswordSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      if (captcha && !answer.token) {
        setRefusal({ title: CAPTCHA_MISSING });
        return;
      }
      const result = await requestPasswordReset(value.email, answer.token);
      if (captcha) answer.renew();
      if (result.ok) setSentTo(value.email);
      else setRefusal(errorNotice(result));
    },
  });

  if (sentTo) {
    return (
      <SignedOutPage
        icon={Mail01}
        title="Check your email"
        description={`If ${sentTo} has an account, we sent a link to choose a new password. It works for one hour.`}
        foot={BACK_TO_SIGN_IN}
      >
        <p className="text-muted-foreground text-sm">
          Nothing arrived? Check your spam folder, or ask whoever runs this server whether email is set up.
        </p>
        <button
          type="button"
          className={cn(QUIET_LINK, "self-start")}
          onClick={() => {
            setSentTo(null);
          }}
        >
          Send it again
        </button>
      </SignedOutPage>
    );
  }

  return (
    <SignedOutPage
      title="Forgot your password?"
      description="Enter your email and we will send you a link to choose a new one."
      foot={BACK_TO_SIGN_IN}
    >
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
              autoFocus
            />
          )}
        </form.AppField>
        {captcha && <CaptchaWidget key={answer.attempt} captcha={captcha} onToken={answer.setToken} />}
        <FormNotice notice={refusal} />
        <form.AppForm>
          <form.SubmitButton size="lg" pendingLabel="Sending...">
            Send reset link
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </SignedOutPage>
  );
}
