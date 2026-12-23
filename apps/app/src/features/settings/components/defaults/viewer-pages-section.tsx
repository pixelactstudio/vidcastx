import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { viewerPagesPatch, viewerPagesValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { ViewerPagesSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("watch-page");

export function ViewerPagesSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: viewerPagesValues(settings),
    validators: { onSubmit: ViewerPagesSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(viewerPagesPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Where the videos can be watched. Each video can override this. Viewers see a change within a minute."
    >
      <SectionForm>
        <form.Field name="watchPageEnabled">
          {(field) => (
            <SwitchRow
              title="Public watch page"
              description="Off: the watch link answers “not found”. The API and the player still play it."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="embedEnabled">
          {(field) => (
            <SwitchRow
              title="Embed"
              description="Off: no website can show the player."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.AppField name="embedDomains">
          {(field) => (
            <field.TextField
              label="Websites that may embed"
              multiline
              placeholder={"example.com\n*.example.com"}
              description="One host name per line. *.example.com covers its subdomains. Empty: any website."
            />
          )}
        </form.AppField>
        <form.Field name="showViewCount">
          {(field) => (
            <SwitchRow
              title="View counts"
              description="Off: public pages do not show how often a video was viewed."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
