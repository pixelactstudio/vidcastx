import type { FolderOption } from "#app/features/members/api/folder-access";

import { Checkbox } from "@vidcastx/ui/components/checkbox";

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
    return (
      <p className="bg-secondary text-muted-foreground rounded-md p-3 text-sm">
        There are no folders yet. Make one in the library first.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <ul className="border-border flex max-h-56 flex-col overflow-y-auto rounded-md border p-1" aria-label="Folders">
        {lines.map((line) => (
          <li key={line.id} style={{ paddingLeft: line.depth * 16 }}>
            <label className="hover:bg-accent flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 text-sm pointer-coarse:min-h-11">
              <Checkbox
                aria-label={line.name}
                checked={value.includes(line.id)}
                onCheckedChange={(checked) => {
                  onChange(checked ? [...value, line.id] : value.filter((id) => id !== line.id));
                }}
              />
              <span className="truncate">{line.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {value.length} {value.length === 1 ? "folder" : "folders"} chosen
      </p>
    </div>
  );
}
