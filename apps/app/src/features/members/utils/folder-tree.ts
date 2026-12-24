interface FolderNode {
  id: string;
  name: string;
  parentId: string | null;
}

/** A folder with how deep it sits, in the order a tree shows them: each folder right above its children. */
export interface FolderLine {
  id: string;
  name: string;
  depth: number;
}

/**
 * Orders folders as a tree, siblings by name. A folder whose parent is not in
 * the list (or a cycle) is shown at the top level, so none goes missing.
 */
export function folderTree(folders: FolderNode[]): FolderLine[] {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, FolderNode[]>();
  for (const folder of folders) {
    const parent = folder.parentId !== null && ids.has(folder.parentId) ? folder.parentId : null;
    children.set(parent, [...(children.get(parent) ?? []), folder]);
  }
  const lines: FolderLine[] = [];
  const seen = new Set<string>();
  const visit = (parent: string | null, depth: number) => {
    const level = (children.get(parent) ?? []).toSorted((a, b) => a.name.localeCompare(b.name));
    for (const folder of level) {
      if (seen.has(folder.id)) continue;
      seen.add(folder.id);
      lines.push({ id: folder.id, name: folder.name, depth });
      visit(folder.id, depth + 1);
    }
  };
  visit(null, 0);
  // Folders caught in a cycle never hang off the top level; list them flat at the end.
  for (const folder of folders) {
    if (!seen.has(folder.id)) lines.push({ id: folder.id, name: folder.name, depth: 0 });
  }
  return lines;
}
