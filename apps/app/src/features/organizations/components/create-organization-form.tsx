import { useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { createOrganization } from "#app/features/organizations/api/organization-actions";
import { CreateOrganizationSchema } from "#app/features/organizations/validator/organization-schema";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

export function CreateOrganizationForm() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { name: "" },
    validators: { onSubmit: CreateOrganizationSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const result = await createOrganization(value.name.trim());
      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }
      await router.invalidate();
      router.history.push(DEFAULT_REDIRECT);
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="name">
        {(field) => (
          <field.TextField label="Organization name" placeholder="Acme Studio" autoFocus autoComplete="organization" />
        )}
      </form.AppField>
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton pendingLabel="Creating...">Create organization</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
