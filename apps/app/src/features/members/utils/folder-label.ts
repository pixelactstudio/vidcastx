/** `Everything`, `No folders`, `Limited · Brand` or `Limited · 3 folders`. */
export function folderLimitLabel(folderNames: readonly string[] | null): string {
  if (folderNames === null) return "Everything";
  if (folderNames.length === 0) return "No folders";
  const [first] = folderNames;
  return `Limited · ${folderNames.length === 1 && first ? first : `${String(folderNames.length)} folders`}`;
}
