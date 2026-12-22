import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { ShieldTick } from "@untitledui/icons";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";

import type { SecondFactorValues } from "#app/features/auth/validator/auth-schema";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { verifySecondFactor } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";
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
          icon={ShieldTick}
          title="Two-factor check"
          description={
            method === "totp"
              ? "Enter the 6-digit code from your authenticator app."
              : "Enter one of the backup codes you saved. Each works once."
          }
          footer={
            <Link to="/sign-in" search={{ redirect: redirectTo }} className={AUTH_LINK}>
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
              {(field) =>
                method === "totp" ? (
                  <field.CodeField label="Code" hideLabel />
                ) : (
                  <field.TextField label="Backup code" autoComplete="one-time-code" autoFocus />
                )
              }
            </form.AppField>
            <form.Field name="trustDevice">
              {(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="trust-device"
                    checked={field.state.value}
                    onCheckedChange={(checked) => {
                      field.handleChange(checked);
                    }}
                  />
                  <FieldLabel htmlFor="trust-device">Trust this device for 30 days</FieldLabel>
                </Field>
              )}
            </form.Field>
            <FormError message={submitError} />
            <form.AppForm>
              <form.SubmitButton size="lg" pendingLabel="Checking...">
                Verify
              </form.SubmitButton>
            </form.AppForm>
            <p className="text-muted-foreground text-center text-sm">
              {method === "totp" ? "Lost your phone? " : "Have your phone? "}
              <button
                type="button"
                className={AUTH_LINK}
                onClick={() => {
                  form.setFieldValue("method", method === "totp" ? "backup" : "totp");
                  form.setFieldValue("code", "");
                  setSubmitError(null);
                }}
              >
                {method === "totp" ? "Use a backup code" : "Use the authenticator app"}
              </button>
            </p>
          </form>
        </AuthLayout>
      )}
    </form.Subscribe>
  );
}
