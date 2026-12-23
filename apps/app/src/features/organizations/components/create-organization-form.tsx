import { useState } from "react";
import { useRouter } from "@tanstack/react-router";

import type { ErrorNotice } from "#app/lib/error-notice";
import { useAppForm } from "#app/components/form/use-app-form";
import { FormNotice } from "#app/components/signed-out-page";
import { createOrganization } from "#app/features/organizations/api/organization-actions";
import { slugify } from "#app/features/organizations/utils/slug";
import { CreateOrganizationSchema } from "#app/features/organizations/validator/organization-schema";
import { errorNotice } from "#app/lib/error-notice";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

/** `secondary` when there are organizations to open instead: then creating one is not the main action. */
export function CreateOrganizationForm({ secondary = false }: { secondary?: boolean }) {
  const router = useRouter();
  const [refusal, setRefusal] = useState<ErrorNotice | null>(null);

  const form = useAppForm({
    defaultValues: { name: "", slug: "" },
    validators: { onSubmit: CreateOrganizationSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      const result = await createOrganization({ name: value.name.trim(), slug: value.slug.trim() });
      if (!result.ok) {
        setRefusal(errorNotice(result));
        return;
      }
      await router.invalidate();
      router.history.push(DEFAULT_REDIRECT);
    },
  });

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="name">
        {(field) => (
          <field.TextField
            label="Organization name"
            placeholder="Acme Studio"
            autoFocus={!secondary}
            autoComplete="organization"
            size="lg"
          />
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
                size="lg"
              />
            )}
          </form.AppField>
        )}
      </form.Subscribe>
      <FormNotice notice={refusal} />
      <form.AppForm>
        <form.SubmitButton size="lg" variant={secondary ? "outline" : "default"} pendingLabel="Creating...">
          Create organization
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
