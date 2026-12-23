import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SelectField } from "#app/features/settings/components/shared/select-field";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import {
  MAX_RESOLUTION_OPTIONS,
  MP4_SUPPORT_OPTIONS,
  PRESET_OPTIONS,
} from "#app/features/settings/constants/media-options";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { mediaPatch, mediaValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { MediaDefaultsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("media");

export function MediaSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: mediaValues(settings),
    validators: { onSubmit: MediaDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(mediaPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="What is made of each new upload. A video can have settings of its own."
    >
      <SectionForm>
        <form.Field name="defaultMp4Support">
          {(field) => (
            <SelectField
              label="Downloads"
              description="Files that viewers can save, under the same rules as the video."
              value={field.state.value}
              options={MP4_SUPPORT_OPTIONS}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="maxResolution">
          {(field) => (
            <SelectField
              label="Highest resolution"
              description="Never above the original. 1440p and 4K take far longer to make and use more storage."
              value={field.state.value}
              options={MAX_RESOLUTION_OPTIONS}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="hevcEnabled">
          {(field) => (
            <SwitchRow
              title="Also make HEVC"
              description="Smaller files for players that support it, next to H.264. HDR stays HDR."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="av1Enabled">
          {(field) => (
            <SwitchRow
              title="Also make AV1"
              description="Smaller still, but slow to make. Skipped when this server has no AV1 encoder."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="hlsEncryption">
          {(field) => (
            <SwitchRow
              title="Encrypt the video (AES-128)"
              description="The key follows the access rules of the video. This is not DRM. Encrypted videos get no HEVC and no AV1."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="encodingPreset">
          {(field) => (
            <SelectField
              label="Quality"
              description="Economy makes smaller files. High spends about 40% more bits on detail."
              value={field.state.value}
              options={PRESET_OPTIONS}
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
