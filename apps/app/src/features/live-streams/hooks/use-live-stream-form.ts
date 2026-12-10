import type { LiveStreamForm } from "#app/features/live-streams/validator/live-stream-schema";
import { useAppForm } from "#app/components/form/use-app-form";
import { liveStreamFormSchema } from "#app/features/live-streams/validator/live-stream-schema";

/**
 * The one form both the create dialog and the settings card run, so they share the fields component.
 * `dvrMaxSeconds` is this server's DVR limit.
 */
export function useLiveStreamForm(
  defaultValues: LiveStreamForm,
  dvrMaxSeconds: number,
  onSubmit: (value: LiveStreamForm) => Promise<void>,
) {
  return useAppForm({
    defaultValues,
    validators: { onSubmit: liveStreamFormSchema(dvrMaxSeconds) },
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });
}

export type LiveStreamFormApi = ReturnType<typeof useLiveStreamForm>;
