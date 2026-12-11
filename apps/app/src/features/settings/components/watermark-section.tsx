import { useQuery } from "@tanstack/react-query";

import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateWatermark, watermarkQueryOptions } from "#app/features/settings/api/watermark";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import {
  WATERMARK_POSITION_LABELS,
  WatermarkPositionSchema,
  WatermarkSchema,
} from "#app/features/settings/validator/watermark-schema";

interface Watermark {
  text: string | null;
  position: keyof typeof WATERMARK_POSITION_LABELS;
  opacity: number;
}

const POSITIONS = WatermarkPositionSchema.options;

function WatermarkForm({ orgId, watermark, canEdit }: { orgId: string; watermark: Watermark; canEdit: boolean }) {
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
    <SettingsSection
      title="Watermark"
      description="Text burned into every rendition of the videos processed from now on. Videos already ready keep theirs."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <SectionHint>A video can take its own text or none through the API, before it is processed.</SectionHint>
          {canEdit ? (
            <form.AppForm>
              <form.Subscribe selector={(state) => state.isDirty}>
                {(isDirty) => (
                  <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                    Save
                  </form.SubmitButton>
                )}
              </form.Subscribe>
            </form.AppForm>
          ) : null}
        </>
      }
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="text">
          {(field) => (
            <field.TextField
              label="Watermark text"
              placeholder="No watermark"
              description="One line, up to 100 characters. Empty: no watermark."
            />
          )}
        </form.AppField>
        <form.Field name="position">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="watermark-position">Position</FieldLabel>
              <NativeSelect
                id="watermark-position"
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  const position = WatermarkPositionSchema.safeParse(event.target.value);
                  if (position.success) field.handleChange(position.data);
                }}
              >
                {POSITIONS.map((position) => (
                  <NativeSelectOption key={position} value={position}>
                    {WATERMARK_POSITION_LABELS[position]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldDescription>Corners keep a small margin from the edge.</FieldDescription>
            </Field>
          )}
        </form.Field>
        <form.AppField name="opacity">
          {(field) => <field.TextField label="Opacity (%)" description="10 to 100. White text with a dark outline." />}
        </form.AppField>
      </fieldset>
    </SettingsSection>
  );
}

/** The organization's watermark (MKT-37), on the Defaults page. */
export function WatermarkSection({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const watermark = useQuery(watermarkQueryOptions(orgId));
  if (watermark.isPending) return <Skeleton className="h-40 w-full" />;
  if (watermark.isError) {
    return (
      <ErrorState
        title="Could not load the watermark"
        error={watermark.error}
        onRetry={() => {
          void watermark.refetch();
        }}
      />
    );
  }
  return <WatermarkForm orgId={orgId} watermark={watermark.data} canEdit={canEdit} />;
}
