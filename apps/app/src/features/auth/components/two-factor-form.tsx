import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SecondFactorValues } from "#app/features/auth/validator/auth-schema";
import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice, QUIET_LINK, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { verifySecondFactor } from "#app/features/auth/api/auth-actions";
import { SecondFactorSchema } from "#app/features/auth/validator/auth-schema";
import { errorNotice } from "#app/lib/error-notice";
import { safeRedirectPath } from "#app/lib/redirect";

const EMPTY: SecondFactorValues = { method: "totp", code: "", trustDevice: false };

/** The second step of signing in to an account with two-factor on (DATA-09). */
export function TwoFactorForm({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);

  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: SecondFactorSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      const result = await verifySecondFactor({
        code: value.code.trim(),
        method: value.method,
        trustDevice: value.trustDevice,
      });
      if (!result.ok) {
        setRefusal(errorNotice(result));
        return;
      }
      await router.invalidate();
      router.history.push(safeRedirectPath(redirectTo));
    },
  });

  return (
    <form.Subscribe selector={(state) => state.values.method}>
      {(method) => (
        <SignedOutPage
          title="Two-factor authentication"
          description={
            method === "totp"
              ? "Enter the 6-digit code from your authenticator app."
              : "Enter one of the backup codes you saved. Each works once."
          }
          foot={
            <Link to="/sign-in" search={{ redirect: redirectTo }} className={TEXT_LINK}>
              Back to sign in
            </Link>
          }
        >
          <form
            className="flex flex-col gap-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="code">
              {(field) =>
                method === "totp" ? (
                  <field.CodeField label="Code" />
                ) : (
                  <field.TextField label="Backup code" autoComplete="one-time-code" size="lg" autoFocus />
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
                  <FieldLabel htmlFor="trust-device">Trust this browser for 30 days</FieldLabel>
                </Field>
              )}
            </form.Field>
            <FormNotice notice={refusal} />
            <form.AppForm>
              <form.SubmitButton size="lg" pendingLabel="Checking...">
                Verify
              </form.SubmitButton>
            </form.AppForm>
            <button
              type="button"
              className={cn(QUIET_LINK, "self-center")}
              onClick={() => {
                form.setFieldValue("method", method === "totp" ? "backup" : "totp");
                form.setFieldValue("code", "");
                setRefusal(null);
              }}
            >
              {method === "totp" ? "Use a backup code instead" : "Use the authenticator app instead"}
            </button>
          </form>
        </SignedOutPage>
      )}
    </form.Subscribe>
  );
}
