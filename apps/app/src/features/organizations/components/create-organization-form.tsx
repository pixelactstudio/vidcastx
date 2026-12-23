import { useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { createOrganization } from "#app/features/organizations/api/organization-actions";
import { slugify } from "#app/features/organizations/utils/slug";
import { CreateOrganizationSchema } from "#app/features/organizations/validator/organization-schema";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

export function CreateOrganizationForm() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { name: "", slug: "" },
    validators: { onSubmit: CreateOrganizationSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const result = await createOrganization({ name: value.name.trim(), slug: value.slug.trim() });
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
      <form.Subscribe selector={(state) => slugify(state.values.name)}>
        {(suggestion) => (
          <form.AppField name="slug">
            {(field) => (
              <field.TextField
                label="Slug (optional)"
                placeholder={suggestion || "acme-studio"}
                description="Lowercase letters, digits and dashes, unique on this server. Left empty, one is made from the name."
              />
            )}
          </form.AppField>
        )}
      </form.Subscribe>
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton size="lg" pendingLabel="Creating...">
          Create organization
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
