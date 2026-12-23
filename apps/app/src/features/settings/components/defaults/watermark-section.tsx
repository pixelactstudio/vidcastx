import { useQuery } from "@tanstack/react-query";

import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import { useUpdateWatermark, watermarkQueryOptions } from "#app/features/settings/api/watermark";
import { WatermarkPreview } from "#app/features/settings/components/defaults/watermark-preview";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SelectField } from "#app/features/settings/components/shared/select-field";
import { UnitField } from "#app/features/settings/components/shared/unit-field";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import {
  WATERMARK_POSITION_LABELS,
  WatermarkPositionSchema,
  WatermarkSchema,
} from "#app/features/settings/validator/watermark-schema";

const SECTION = defaultsSection("watermark");

const POSITIONS = WatermarkPositionSchema.options.map((value) => ({ value, label: WATERMARK_POSITION_LABELS[value] }));

interface Watermark {
  text: string | null;
  position: keyof typeof WATERMARK_POSITION_LABELS;
  opacity: number;
}

function WatermarkForm({ watermark }: { watermark: Watermark }) {
  const { id: orgId } = useActiveOrg();
  const update = useUpdateWatermark(orgId);
  const form = useAppForm({
    defaultValues: { text: watermark.text ?? "", position: watermark.position, opacity: String(watermark.opacity) },
    validators: { onSubmit: WatermarkSchema },
    onSubmit: async ({ value, formApi }) => {
      const text = value.text.trim();
      try {
        const saved = await update.mutateAsync({
          text: text === "" ? null : text,
          position: value.position,
          opacity: Number(value.opacity),
        });
        formApi.reset({ text: saved.text ?? "", position: saved.position, opacity: String(saved.opacity) });
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("watermark save failed", error);
      }
    },
  });

  return (
    <SectionForm>
      <form.AppField name="text">
        {(field) => (
          <field.TextField
            label="Text"
            placeholder="No watermark"
            description="One line, up to 100 characters. White with a dark outline."
          />
        )}
      </form.AppField>
      <form.Field name="position">
        {(field) => (
          <SelectField label="Position" value={field.state.value} options={POSITIONS} onChange={field.handleChange} />
        )}
      </form.Field>
      <form.Field name="opacity">
        {(field) => (
          <UnitField
            label="Opacity"
            unit="%"
            description="10 to 100."
            value={field.state.value}
            errors={field.state.meta.errors}
            onBlur={field.handleBlur}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (values.text.trim() === "" ? null : <WatermarkPreview {...values} />)}
      </form.Subscribe>
      <form.Subscribe selector={formStatus}>
        {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
      </form.Subscribe>
    </SectionForm>
  );
}

/** The organization's watermark (MKT-37). */
export function WatermarkSection() {
  const { id: orgId } = useActiveOrg();
  const watermark = useQuery(watermarkQueryOptions(orgId));
  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="Text in the picture of every video that is processed from now on. Finished videos stay as they are."
    >
      {watermark.isPending ? <RowsSkeleton /> : null}
      {watermark.isLoadingError ? (
        <LoadError
          title="The watermark could not be loaded"
          error={watermark.error}
          onRetry={() => {
            void watermark.refetch();
          }}
        />
      ) : null}
      {watermark.data ? <WatermarkForm watermark={watermark.data} /> : null}
    </SettingsSection>
  );
}
