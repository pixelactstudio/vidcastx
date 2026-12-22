import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Key01, LinkBroken01 } from "@untitledui/icons";
import { toast } from "sonner";

import { buttonVariants } from "@vidcastx/ui/components/button";

import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { resetPassword } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";
import { resetLinkState } from "#app/features/auth/utils/reset-link";
import { ResetPasswordSchema } from "#app/features/auth/validator/auth-schema";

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
    <AuthLayout
      icon={LinkBroken01}
      tone="warning"
      title="This link no longer works"
      description="Reset links expire after one hour and work once. Ask for a new one."
      footer={
        <Link to="/sign-in" className={AUTH_LINK}>
          Back to sign in
        </Link>
      }
    >
      <Link to="/forgot-password" className={buttonVariants({ size: "lg" })}>
        Send a new link
      </Link>
    </AuthLayout>
  );
}

function NewPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { password: "", confirmPassword: "" },
    validators: { onSubmit: ResetPasswordSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const result = await resetPassword(value.password, token);
      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }
      toast.success("Password updated. Sign in with your new password.");
      await router.navigate({ to: "/sign-in" });
    },
  });

  return (
    <AuthLayout
      icon={Key01}
      title="Set a new password"
      description="Resetting it signs you out on every other device."
    >
      <form
        className="flex flex-col gap-4"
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
              description="Use 8 to 128 characters."
              autoFocus
            />
          )}
        </form.AppField>
        <form.AppField name="confirmPassword">
          {(field) => <field.TextField label="Confirm password" type="password" autoComplete="new-password" />}
        </form.AppField>
        <FormError message={submitError} />
        <form.AppForm>
          <form.SubmitButton size="lg" pendingLabel="Saving...">
            Reset password
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
