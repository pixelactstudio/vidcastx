import { Mail01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";

import { useAppForm } from "#app/components/form/use-app-form";
import { useChangeEmail } from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { ChangeEmailSchema } from "#app/features/settings/validator/settings-schema";

/** Moves the account to another address, confirmed from that address when the current one is verified. */
export function EmailSection({ email, emailVerified }: { email: string; emailVerified: boolean }) {
  const change = useChangeEmail(emailVerified);
  const form = useAppForm({
    defaultValues: { newEmail: "" },
    validators: { onSubmit: ChangeEmailSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await change.mutateAsync(value.newEmail.trim().toLowerCase());
        formApi.reset({ newEmail: "" });
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the address to retry.
        console.error("email change failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="Email address"
      description="The address you sign in with and receive invitations at."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <SectionHint>
            {emailVerified
              ? "We send a link to the new address. Nothing changes until you open it."
              : "The new address replaces this one at once."}
          </SectionHint>
          <form.AppForm>
            <form.SubmitButton pendingLabel="Sending...">Change email</form.SubmitButton>
          </form.AppForm>
        </>
      }
    >
      <div className="flex items-center gap-2 text-sm">
        <Mail01 aria-hidden className="text-muted-foreground size-4" />
        <span className="min-w-0 flex-1 truncate font-medium">{email}</span>
        <Badge variant={emailVerified ? "success" : "outline"}>{emailVerified ? "Verified" : "Not verified"}</Badge>
      </div>
      <form.AppField name="newEmail">
        {(field) => <field.TextField label="New email address" type="email" autoComplete="email" />}
      </form.AppField>
    </SettingsSection>
  );
}
