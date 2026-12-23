import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { UnitField } from "#app/features/settings/components/shared/unit-field";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { retentionPatch, retentionValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { RetentionDefaultsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("retention");

export function RetentionTokensSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: retentionValues(settings),
    validators: { onSubmit: RetentionDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(retentionPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const { trashRetentionDays, sourceRetentionDays, playbackTokenTtlSeconds } = settings.instanceDefaults;
  const tokenMinutes = String(playbackTokenTtlSeconds / 60);
  const originals =
    sourceRetentionDays === 0
      ? "Empty or 0: forever."
      : `Empty: ${String(sourceRetentionDays)} days. 0: forever.`;

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Leave a field empty to use what is set for the server."
    >
      <SectionForm>
        <form.Field name="trashRetentionDays">
          {(field) => (
            <UnitField
              label="Keep videos in the trash for"
              unit="days"
              placeholder={String(trashRetentionDays)}
              description={`1 to 365. Empty: ${String(trashRetentionDays)} days, as set for the server. Applies at the next purge, which runs every hour.`}
              value={field.state.value}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="sourceRetentionDays">
          {(field) => (
            <UnitField
              label="Keep original files for"
              unit="days"
              placeholder={sourceRetentionDays === 0 ? "Forever" : String(sourceRetentionDays)}
              description={`After that the original is deleted and the video still plays. Retry, downloads and clips need the original. ${originals}`}
              value={field.state.value}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="playbackTokenTtlMinutes">
          {(field) => (
            <UnitField
              label="Playback tokens last"
              unit="minutes"
              placeholder={tokenMinutes}
              description="For tokens that name no lifetime. At most 10,080, or 7 days."
              value={field.state.value}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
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
