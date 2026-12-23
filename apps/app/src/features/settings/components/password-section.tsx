import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { PasswordField } from "@vidcastx/ui/sdk/password-field";

import { useAppForm } from "#app/components/form/use-app-form";
import { useChangePassword } from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { ChangePasswordSchema } from "#app/features/settings/validator/settings-schema";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "", revokeOtherSessions: true };

const PASSWORD_FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Confirm the new password", autoComplete: "new-password" },
] as const;

export function PasswordSection({ userId }: { userId: string }) {
  const change = useChangePassword(userId);
  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: ChangePasswordSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await change.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
          revokeOtherSessions: value.revokeOtherSessions,
        });
        formApi.reset(EMPTY);
      } catch (error) {
        // The mutation already logged it and showed a toast (a wrong current password, usually).
        console.error("password change failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="Password"
      description="Change the password you sign in with."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <SectionHint>Use 8 to 128 characters.</SectionHint>
          <form.AppForm>
            <form.SubmitButton pendingLabel="Changing...">Change password</form.SubmitButton>
          </form.AppForm>
        </>
      }
    >
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {PASSWORD_FIELDS.map((entry) => (
          <form.Field key={entry.name} name={entry.name}>
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor={entry.name}>{entry.label}</FieldLabel>
                  <PasswordField
                    id={entry.name}
                    name={entry.name}
                    autoComplete={entry.autoComplete}
                    value={field.state.value}
                    invalid={invalid}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                  />
                  {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                </Field>
              );
            }}
          </form.Field>
        ))}
      </div>
      <form.Field name="revokeOtherSessions">
        {(field) => (
          <Field orientation="horizontal">
            <Checkbox
              id="revoke-other-sessions"
              checked={field.state.value}
              onCheckedChange={(checked) => {
                field.handleChange(checked);
              }}
            />
            <FieldLabel htmlFor="revoke-other-sessions">Sign out every other device</FieldLabel>
          </Field>
        )}
      </form.Field>
    </SettingsSection>
  );
}
