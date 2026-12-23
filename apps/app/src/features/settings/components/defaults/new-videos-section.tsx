import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { SettingsSection } from "#app/components/settings-section";
import { FolderSelect } from "#app/features/library";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { NO_FOLDER } from "#app/features/settings/hooks/use-folder-name";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { videoPatch, videoValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { VideoDefaultsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("new-videos");

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public", hint: "Anyone with the link can watch." },
  { value: "private", label: "Private", hint: "Only people in this organization, and viewers with a signed link." },
] as const;

export function NewVideosSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: videoValues(settings),
    validators: { onSubmit: VideoDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(videoPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Where uploads, imports and live streams go, and who can watch them. Applies to what is made from now on."
    >
      <SectionForm>
        <form.Field name="defaultVisibility">
          {(field) => (
            <RadioCards
              id="default-visibility"
              label="Visibility"
              value={field.state.value}
              onChange={field.handleChange}
              options={VISIBILITY_OPTIONS}
            />
          )}
        </form.Field>
        <form.Field name="defaultFolderId">
          {(field) => (
            <FolderSelect
              label="Folder"
              description="Used when an upload does not name a folder."
              noFolderLabel={NO_FOLDER}
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="requireReview">
          {(field) => (
            <SwitchRow
              title="Review before publishing"
              description="A member's video stays private until an owner or admin approves it. Owners, admins and API keys publish directly."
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
