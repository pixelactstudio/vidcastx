import { useAppForm } from "#app/components/form/use-app-form";
import { TwoFactorPasswordSchema } from "#app/features/settings/validator/settings-schema";

/** Asks for the password (when the account has one), then runs `onConfirm` with it. */
export function PasswordForm({
  hasPassword,
  label,
  pendingLabel,
  onConfirm,
}: {
  hasPassword: boolean;
  label: string;
  pendingLabel: string;
  onConfirm: (password: string) => Promise<unknown>;
}) {
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: TwoFactorPasswordSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await onConfirm(value.password);
        formApi.reset({ password: "" });
      } catch (error) {
        // The mutation already logged it and showed a toast (a wrong password, usually).
        console.error(`${label} failed`, error);
      }
    },
  });
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {hasPassword ? (
        <div className="flex-1">
          <form.AppField name="password">
            {(field) => <field.TextField label="Account password" type="password" autoComplete="current-password" />}
          </form.AppField>
        </div>
      ) : null}
      <form.AppForm>
        <form.SubmitButton pendingLabel={pendingLabel}>{label}</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
