import { CopyField } from "#app/components/copy-field";
import { Fact, FactList } from "#app/components/facts";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import { useUpdateOrganization } from "#app/features/settings/api/organization-mutations";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { OrganizationSchema } from "#app/features/settings/validator/settings-schema";

function OrganizationId() {
  const { id } = useActiveOrg();
  return (
    <CopyField id="organization-id" label="Organization ID" value={id} description="For the API and for support." />
  );
}

function GeneralForm({ name, slug }: { name: string; slug: string }) {
  const update = useUpdateOrganization();
  const form = useAppForm({
    defaultValues: { name, slug },
    validators: { onSubmit: OrganizationSchema },
    onSubmit: async ({ value, formApi }) => {
      const next = { name: value.name.trim(), slug: value.slug.trim() };
      try {
        await update.mutateAsync(next);
        formApi.reset(next);
      } catch (error) {
        // The mutation already logged it and showed a toast (a slug in use, usually).
        console.error("organization save failed", error);
      }
    },
  });

  return (
    <SectionForm>
      <form.AppField name="name">{(field) => <field.TextField label="Organization name" />}</form.AppField>
      <form.AppField name="slug">
        {(field) => (
          <field.TextField
            label="Slug"
            description="Lowercase letters, digits and dashes. No other organization on this server can have the same one."
          />
        )}
      </form.AppField>
      <OrganizationId />
      <form.Subscribe selector={formStatus}>
        {(status) => <SavePart name="General" {...status} {...formSave(form)} />}
      </form.Subscribe>
    </SectionForm>
  );
}

export function GeneralSection({ name, slug, canEdit }: { name: string; slug: string; canEdit: boolean }) {
  return (
    <SettingsSection
      title="General"
      description={
        canEdit
          ? "The name that everyone sees, and the short name that identifies it."
          : "Only owners and admins can change these."
      }
    >
      {canEdit ? (
        <GeneralForm key={`${name}:${slug}`} name={name} slug={slug} />
      ) : (
        <>
          <FactList labelWidth={208} lines className="max-md:[--fact-label:6rem]!">
            <Fact label="Name">{name}</Fact>
            <Fact label="Slug">
              <span className="font-mono">{slug}</span>
            </Fact>
          </FactList>
          <OrganizationId />
        </>
      )}
    </SettingsSection>
  );
}
