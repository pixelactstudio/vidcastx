import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { ColorField } from "#app/features/settings/components/defaults/color-field";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { brandingPatch, brandingValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { BrandingSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("branding");

export function BrandingSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: brandingValues(settings),
    validators: { onSubmit: BrandingSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(brandingPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Shown on the watch page and in embeds, in page titles and in link previews."
    >
      <SectionForm>
        <form.AppField name="brandName">
          {(field) => (
            <field.TextField
              label="Display name"
              description="Takes the place of the product's name. Empty: the product's own."
            />
          )}
        </form.AppField>
        <form.Field name="brandAccentColor">
          {(field) => (
            <ColorField
              label="Accent color"
              description="Buttons and links on the watch page."
              value={field.state.value}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="brandPlayerColor">
          {(field) => (
            <ColorField
              label="Player color"
              description="The controls of the player. Empty: the accent color."
              value={field.state.value}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.AppField name="brandLogoUrl">
          {(field) => <field.TextField label="Logo address" description="An address that starts with https://" />}
        </form.AppField>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
