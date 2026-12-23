import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { restrictionsPatch, restrictionsValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { PlaybackRestrictionsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("restrictions");

export function RestrictionsSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: restrictionsValues(settings),
    validators: { onSubmit: PlaybackRestrictionsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(restrictionsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Networks that may play the videos. Each video can override this. A change takes up to a minute."
    >
      <SectionForm>
        <form.AppField name="ipAllowList">
          {(field) => (
            <field.TextField
              label="Allowed addresses"
              multiline
              placeholder={"203.0.113.0/24\n2001:db8::/32"}
              description="One address or range per line. Only these networks can play. Empty: every network."
            />
          )}
        </form.AppField>
        <form.AppField name="ipDenyList">
          {(field) => (
            <field.TextField
              label="Blocked addresses"
              multiline
              placeholder="198.51.100.7"
              description="These networks cannot play, even when they are also allowed."
            />
          )}
        </form.AppField>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
