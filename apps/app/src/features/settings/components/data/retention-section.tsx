import { useQuery } from "@tanstack/react-query";

import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { organizationSettingsQueryOptions } from "#app/features/organizations";
import { useUpdateRetention } from "#app/features/settings/api/retention";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { UnitField } from "#app/features/settings/components/shared/unit-field";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { VideoRetentionSchema } from "#app/features/settings/validator/data-settings-schema";

function DaysForm({ orgId, days }: { orgId: string; days: number | null }) {
  const update = useUpdateRetention(orgId);
  const form = useAppForm({
    defaultValues: { videoRetentionDays: days === null ? "" : String(days) },
    validators: { onSubmit: VideoRetentionSchema },
    onSubmit: async ({ value, formApi }) => {
      const typed = value.videoRetentionDays.trim();
      try {
        await update.mutateAsync({ videoRetentionDays: typed === "" ? null : Number(typed) });
        formApi.reset({ videoRetentionDays: typed });
      } catch (error) {
        // The mutation already logged it and showed a toast; the typed number stays.
        console.error("retention save failed", error);
      }
    },
  });
  return (
    <SectionForm>
      <form.Field name="videoRetentionDays">
        {(field) => (
          <UnitField
            label="Keep videos for"
            unit="days"
            placeholder="Forever"
            description="1 to 3,650, counted from the upload. Empty: until someone deletes them. Checked every hour. Drafts and videos on hold never move."
            value={field.state.value}
            errors={field.state.meta.errors}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
          />
        )}
      </form.Field>
      <form.Subscribe selector={formStatus}>
        {(status) => <SavePart name="Retention" {...status} {...formSave(form)} />}
      </form.Subscribe>
    </SectionForm>
  );
}

/** How long videos are kept before they go to the trash (MKT-18). */
export function RetentionSection({ orgId, days }: { orgId: string; days: number | null }) {
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const trashDays = settings.data
    ? (settings.data.trashRetentionDays ?? settings.data.instanceDefaults.trashRetentionDays)
    : null;
  const inTrash = trashDays === null ? "as long as" : `for ${String(trashDays)} more days, as`;
  return (
    <SettingsSection
      title="Retention"
      description={`Moves videos to the trash when they reach an age. The trash then keeps them ${inTrash} set under Defaults.`}
    >
      <DaysForm key={days} orgId={orgId} days={days} />
    </SettingsSection>
  );
}
