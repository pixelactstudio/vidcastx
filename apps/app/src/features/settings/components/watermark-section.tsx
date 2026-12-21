import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateWatermark, watermarkQueryOptions } from "#app/features/settings/api/watermark";
import { SaveRegistration } from "#app/features/settings/components/save-registration";
import { SettingsSection } from "#app/features/settings/components/settings-section";
import { WATERMARK_POSITION_LABELS, WatermarkSchema } from "#app/features/settings/validator/watermark-schema";

interface Watermark {
  text: string | null;
  position: keyof typeof WATERMARK_POSITION_LABELS;
  opacity: number;
}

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
      description="Text burned into every rendition of the videos processed from now on. Videos already ready keep theirs. A video can take its own text or none through the API."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="flex flex-col gap-4">
          <form.AppField name="text">
            {(field) => (
              <field.TextField
                label="Watermark text"
                placeholder="No watermark"
                description="One line, up to 100 characters. Empty: no watermark."
              />
            )}
          </form.AppField>
          <div className="flex flex-wrap items-start gap-4">
            <form.Field name="position">
              {(field) => <PositionGrid value={field.state.value} onChange={field.handleChange} />}
            </form.Field>
            <div className="min-w-40 flex-1">
              <form.AppField name="opacity">
                {(field) => <field.TextField label="Opacity (%)" description="10 to 100." />}
              </form.AppField>
            </div>
          </div>
        </div>
        <form.Subscribe selector={(state) => state.values}>
          {(values) => (
            <div
              aria-hidden
              className="bg-media-placeholder relative aspect-video self-start overflow-hidden rounded-lg"
            >
              <span className="bg-media-chip text-media-fg absolute top-2 left-2 rounded-sm px-1.5 text-xs">
                Preview
              </span>
              <span
                className={cn("text-media-fg absolute truncate px-2 py-1 text-xs", PREVIEW_PLACES[values.position])}
                style={{ opacity: Number(values.opacity) / 100 }}
              >
                {values.text}
              </span>
            </div>
          )}
        </form.Subscribe>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

const PREVIEW_PLACES: Record<Watermark["position"], string> = {
  "top-left": "top-8 left-0",
  "top-right": "top-0 right-0",
  "bottom-left": "bottom-0 left-0",
  "bottom-right": "right-0 bottom-0",
  center: "inset-x-0 top-1/2 -translate-y-1/2 text-center",
};

/** The watermark's places laid out as on the picture; the cells between them hold nothing. */
const GRID = [
  { cell: "a", position: "top-left" },
  { cell: "b", position: null },
  { cell: "c", position: "top-right" },
  { cell: "d", position: null },
  { cell: "e", position: "center" },
  { cell: "f", position: null },
  { cell: "g", position: "bottom-left" },
  { cell: "h", position: null },
  { cell: "i", position: "bottom-right" },
] as const;

function PositionGrid({
  value,
  onChange,
}: {
  value: Watermark["position"];
  onChange: (position: Watermark["position"]) => void;
}) {
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1.5 text-sm font-medium">Position</legend>
      <div className="grid w-28 grid-cols-3 gap-1 rounded-lg border p-1">
        {GRID.map(({ cell, position }) =>
          position ? (
            <label key={cell} className="cursor-pointer">
              <input
                type="radio"
                name="watermark-position"
                className="peer sr-only"
                aria-label={WATERMARK_POSITION_LABELS[position]}
                checked={value === position}
                onChange={() => {
                  onChange(position);
                }}
              />
              <span className="bg-secondary peer-checked:bg-primary peer-focus-visible:ring-ring/50 block h-5 rounded-sm peer-focus-visible:ring-2" />
            </label>
          ) : (
            <span key={cell} aria-hidden />
          ),
        )}
      </div>
    </fieldset>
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
