import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Switch } from "@vidcastx/ui/components/switch";

import type { SecondFactorValues } from "#app/features/auth/validator/auth-schema";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { verifySecondFactor } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { SecondFactorSchema } from "#app/features/auth/validator/auth-schema";
import { safeRedirectPath } from "#app/lib/redirect";

const EMPTY: SecondFactorValues = { method: "totp", code: "", trustDevice: false };

/** The second step of signing in to an account with two-factor on (DATA-09). */
export function TwoFactorForm({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: SecondFactorSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const result = await verifySecondFactor({
        code: value.code.trim(),
        method: value.method,
        trustDevice: value.trustDevice,
      });
      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }
      await router.invalidate();
      router.history.push(safeRedirectPath(redirectTo));
    },
  });

  return (
    <form.Subscribe selector={(state) => state.values.method}>
      {(method) => (
        <AuthLayout
          title="Two-factor authentication"
          description={
            method === "totp"
              ? "Enter the 6-digit code from your authenticator app."
              : "Enter one of the backup codes you saved. Each works once."
          }
          footer={
            <Link to="/sign-in" search={{ redirect: redirectTo }} className="underline underline-offset-4">
              Back to sign in
            </Link>
          }
        >
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="code">
              {(field) => (
                <field.TextField
                  label={method === "totp" ? "Code" : "Backup code"}
                  autoComplete="one-time-code"
                  autoFocus
                />
              )}
            </form.AppField>
            <form.Field name="trustDevice">
              {(field) => (
                <Field orientation="horizontal">
                  <Switch
                    id="trust-device"
                    checked={field.state.value}
                    onCheckedChange={(checked) => {
                      field.handleChange(checked);
                    }}
                  />
                  <FieldLabel htmlFor="trust-device">Trust this browser for 30 days</FieldLabel>
                </Field>
              )}
            </form.Field>
            <FormError message={submitError} />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Checking...">Verify</form.SubmitButton>
            </form.AppForm>
            <button
              type="button"
              className="text-muted-foreground self-center text-xs underline underline-offset-4"
              onClick={() => {
                form.setFieldValue("method", method === "totp" ? "backup" : "totp");
                form.setFieldValue("code", "");
                setSubmitError(null);
              }}
            >
              {method === "totp" ? "Use a backup code instead" : "Use the authenticator app instead"}
            </button>
          </form>
        </AuthLayout>
      )}
    </form.Subscribe>
  );
}
