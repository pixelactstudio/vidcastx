import type { OrganizationSettingsPatch } from "#app/features/settings/utils/organization-defaults";
import { useUpdateOrganizationSettings } from "#app/features/settings/api/organization-defaults";

/** Saves one section's values and resets its form to what the API stored. */
export function useSaveSettings() {
  const update = useUpdateOrganizationSettings();
  return async (patch: OrganizationSettingsPatch, reset: () => void) => {
    try {
      await update.mutateAsync(patch);
      reset();
    } catch (error) {
      // The mutation already logged it and showed a toast; the section stays unsaved.
      console.error("settings save failed", error);
    }
  };
}
