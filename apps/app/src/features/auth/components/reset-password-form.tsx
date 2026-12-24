import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { SlashCircle01 } from "@untitledui/icons";
import { toast } from "sonner";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { resetPassword } from "#app/features/auth/api/auth-actions";
import { resetLinkState } from "#app/features/auth/utils/reset-link";
import { ResetPasswordSchema } from "#app/features/auth/validator/auth-schema";
import { errorNotice } from "#app/lib/error-notice";

interface ResetPasswordFormProps {
  /** From the emailed link: `?token=…`, or `?error=INVALID_TOKEN` when the server rejected it. */
  token?: string | undefined;
  error?: string | undefined;
}

export function ResetPasswordForm({ token, error }: ResetPasswordFormProps) {
  const link = resetLinkState({ token, error });
  if (link.status === "invalid") return <InvalidLink />;
  return <NewPasswordForm token={link.token} />;
}

function InvalidLink() {
  return (
    <SignedOutPage
      icon={SlashCircle01}
      title="This link no longer works"
      description="Reset links expire after one hour and work once. Ask for a new one."
      foot={
        <Link to="/sign-in" className={TEXT_LINK}>
          Back to sign in
        </Link>
      }
    >
      <Link to="/forgot-password" className={cn(buttonVariants({ size: "lg" }))}>
        Send me a new link
      </Link>
    </SignedOutPage>
  );
}

function NewPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);

  const form = useAppForm({
    defaultValues: { password: "", confirmPassword: "" },
    validators: { onSubmit: ResetPasswordSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      const result = await resetPassword(value.password, token);
      if (!result.ok) {
        setRefusal(errorNotice(result));
        return;
      }
      toast.success("Password updated", { description: "Sign in with your new password." });
      await router.navigate({ to: "/sign-in" });
    },
  });

  return (
    <SignedOutPage title="Choose a new password" description="You will be signed out everywhere else.">
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              description="8 to 128 characters."
              size="lg"
              autoFocus
            />
          )}
        </form.AppField>
        <form.AppField name="confirmPassword">
          {(field) => (
            <field.TextField label="Confirm password" type="password" autoComplete="new-password" size="lg" />
          )}
        </form.AppField>
        <FormNotice notice={refusal} />
        <form.AppForm>
          <form.SubmitButton size="lg" pendingLabel="Updating...">
            Update password
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </SignedOutPage>
  );
}
