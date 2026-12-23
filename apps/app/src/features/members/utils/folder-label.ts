/** "Everything", "No folders", the names of up to `max` folders, or "11 folders". */
export function folderLimitLabel(folderNames: readonly string[] | null, max = 3): string {
  if (folderNames === null) return "Everything";
  if (folderNames.length === 0) return "No folders";
  return folderNames.length <= max ? folderNames.join(", ") : `${String(folderNames.length)} folders`;
}
