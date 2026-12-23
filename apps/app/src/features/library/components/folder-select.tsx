import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "@untitledui/icons";

import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { fieldSurface } from "@vidcastx/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { cn } from "@vidcastx/ui/lib/utils";

import { FolderPicker } from "#app/features/library/components/folder-picker";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
import { useActiveOrg } from "#app/features/organizations";
import { folderQueryOptions } from "#app/lib/folder-query";

interface FolderSelectProps {
  label: string;
  description: string;
  value: string | null;
  onChange: (folderId: string | null) => void;
  /** What no folder is called here. */
  noFolderLabel?: string;
}

/** A folder as a form field: its name, which opens the folder tree. */
export function FolderSelect({ label, description, value, onChange, noFolderLabel = ROOT_LABEL }: FolderSelectProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { id: orgId } = useActiveOrg();
  const folder = useQuery(folderQueryOptions(orgId, value ?? "", value !== null));
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          className={cn(
            fieldSurface,
            "flex h-9 w-full items-center gap-2 px-2.75 text-left text-sm pointer-coarse:h-11",
          )}
        >
          <span className="min-w-0 flex-1 truncate">{value === null ? noFolderLabel : (folder.data?.name ?? "…")}</span>
          <ChevronDown className="text-icon size-4 shrink-0" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--anchor-width) min-w-72">
          <FolderPicker value={value} onChange={onChange} />
        </PopoverContent>
      </Popover>
      <FieldDescription>{description}</FieldDescription>
    </Field>
  );
}
