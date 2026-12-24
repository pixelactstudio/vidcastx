import type { AiSettingsPatch } from "#app/features/settings/utils/ai-settings";
import { useUpdateAiSettings } from "#app/features/settings/api/ai-settings";

/** Saves one section's values and resets its form to what the API stored. */
export function useSaveAiSettings() {
  const update = useUpdateAiSettings();
  return async (patch: AiSettingsPatch, reset: () => void) => {
    try {
      await update.mutateAsync(patch);
      reset();
    } catch (error) {
      // The mutation already logged it and showed a toast; the section stays unsaved.
      console.error("AI settings save failed", error);
    }
  };
}
