import type { ReactNode } from "react";

import { SaveBar } from "#app/components/save-bar";
import { SaveRegistryContext } from "#app/features/settings/context/save-registry-context";
import { useSaveRegistryState } from "#app/features/settings/hooks/use-save-registry";
import { lostMessage, saveMessage } from "#app/features/settings/utils/save-form";

/**
 * One save bar for every form inside. Saving sends each changed form on its own, so what fails stays unsaved
 * and the bar says so.
 */
export function SaveScope({
  children,
  listSections = false,
  message = "You have changes that are not saved.",
}: {
  children: ReactNode;
  /** The bar names the sections with changes, for a long page. */
  listSections?: boolean;
  message?: string;
}) {
  const registry = useSaveRegistryState();
  return (
    <SaveRegistryContext value={registry}>
      {children}
      <SaveBar
        dirty={registry.summary.changed.length > 0}
        saving={registry.summary.saving}
        onSave={registry.saveAll}
        onDiscard={registry.discardAll}
        message={saveMessage(registry.summary, { failed: registry.failed, listSections, message })}
        lost={lostMessage(registry.summary, listSections)}
      />
    </SaveRegistryContext>
  );
}
