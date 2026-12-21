import { Checkbox } from "@vidcastx/ui/components/checkbox";

import type { FolderOption } from "#app/features/members/api/folder-access";
import { folderTree } from "#app/features/members/utils/folder-tree";

interface FolderChecklistProps {
  folders: FolderOption[];
  value: readonly string[];
  onChange: (folderIds: string[]) => void;
}

/** The organization's folders as a tree of checkboxes. Picking a folder includes the folders inside it. */
export function FolderChecklist({ folders, value, onChange }: FolderChecklistProps) {
  const lines = folderTree(folders);
  if (lines.length === 0) {
    return <p className="text-muted-foreground text-sm">There are no folders yet. Create one in the library first.</p>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-lg border" aria-label="Folders">
        {lines.map((line) => (
          <li key={line.id} className="flex items-center gap-2 px-3 py-2" style={{ paddingLeft: 12 + line.depth * 16 }}>
            <Checkbox
              aria-label={line.name}
              checked={value.includes(line.id)}
              onCheckedChange={(checked) => {
                onChange(checked ? [...value, line.id] : value.filter((id) => id !== line.id));
              }}
            />
            <span className="truncate text-sm">{line.name}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">Picking a folder includes the folders inside it.</p>
    </div>
  );
}
