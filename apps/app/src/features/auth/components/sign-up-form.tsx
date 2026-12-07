import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { signUpWithEmail } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { CheckEmail } from "#app/features/auth/components/check-email";
import { OrDivider } from "#app/features/auth/components/or-divider";
import { SocialButtons } from "#app/features/auth/components/social-buttons";
import { SignUpSchema } from "#app/features/auth/validator/auth-schema";
import { safeRedirectPath } from "#app/lib/redirect";

export function SignUpForm({
  redirectTo,
  socialProviders,
}: {
  redirectTo?: string;
  socialProviders: SocialProvider[];
}) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: { onSubmit: SignUpSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const result = await signUpWithEmail(value, redirectTo);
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
      description="Host your own video infrastructure."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/sign-in" search={{ redirect: redirectTo }} className="underline underline-offset-4">
            Sign in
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
        <form.AppField name="name">{(field) => <field.TextField label="Name" autoComplete="name" />}</form.AppField>
        <form.AppField name="email">
          {(field) => <field.TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" />}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="Password"
              type="password"
              autoComplete="new-password"
              description="8 to 32 characters."
            />
          )}
        </form.AppField>
        <FormError message={submitError} />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Creating account...">Create account</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
