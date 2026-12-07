export const DEFAULT_FOLDER_COLOR = "#64748b";

/** The body of `POST /v1/folders`: the studio only asks for a name and a parent. */
export function buildCreateFolderBody(name: string, parentId: string | null) {
  return {
    name: name.trim(),
    parentId,
    visibility: "private" as const,
    color: DEFAULT_FOLDER_COLOR,
    pinned: false,
    defaultVideoPrivate: true,
  };
}
