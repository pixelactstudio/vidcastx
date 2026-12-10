import type { FolderPatch } from "#app/features/library/api/folder-mutations";
import type { FolderSettingsValues } from "#app/features/library/validator/library-schema";

export interface FolderSettingsSource {
  name: string;
  description?: string | null | undefined;
  color: string;
  visibility: "private" | "public";
  defaultVideoPrivate?: boolean | undefined;
  pinned: boolean;
}

/** The settings form's starting values for a folder. */
export function settingsFromFolder(folder: FolderSettingsSource): FolderSettingsValues {
  return {
    name: folder.name,
    description: folder.description ?? "",
    color: folder.color,
    visibility: folder.visibility,
    defaultVideoPrivate: folder.defaultVideoPrivate ?? true,
    pinned: folder.pinned,
  };
}

/** Only what changed; the name trimmed, an emptied description sent as `null`. */
export function buildFolderPatch(folder: FolderSettingsSource, values: FolderSettingsValues): FolderPatch {
  const before = settingsFromFolder(folder);
  const patch: FolderPatch = {};
  const name = values.name.trim();
  if (name !== before.name) patch.name = name;
  const description = values.description.trim();
  if (description !== before.description.trim()) patch.description = description === "" ? null : description;
  if (values.color.toLowerCase() !== before.color.toLowerCase()) patch.color = values.color;
  if (values.visibility !== before.visibility) patch.visibility = values.visibility;
  if (values.defaultVideoPrivate !== before.defaultVideoPrivate) patch.defaultVideoPrivate = values.defaultVideoPrivate;
  if (values.pinned !== before.pinned) patch.pinned = values.pinned;
  return patch;
}
