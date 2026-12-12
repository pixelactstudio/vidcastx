import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";

import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateProfile } from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { ProfileSchema } from "#app/features/settings/validator/settings-schema";

export function ProfileSection({ name, email }: { name: string; email: string }) {
  const update = useUpdateProfile();
  const form = useAppForm({
    defaultValues: { name },
    validators: { onSubmit: ProfileSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync(value.name.trim());
        formApi.reset({ name: value.name.trim() });
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the typed name to retry.
        console.error("profile save failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="Profile"
      description="How you appear to the people in your organizations."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <SectionHint>Your name shows in member lists and invitations.</SectionHint>
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save profile
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </>
      }
    >
      <form.AppField name="name">{(field) => <field.TextField label="Name" autoComplete="name" />}</form.AppField>
      <Field>
        <FieldLabel htmlFor="account-email">Email</FieldLabel>
        <Input id="account-email" value={email} readOnly disabled />
        <FieldDescription>The address you sign in with and receive invitations at. Change it below.</FieldDescription>
      </Field>
    </SettingsSection>
  );
}
