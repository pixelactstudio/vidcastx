import { useId, useState } from "react";
import { ChevronDown } from "@untitledui/icons";

import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { fieldSurface } from "@vidcastx/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { cn } from "@vidcastx/ui/lib/utils";

import { FolderPicker } from "#app/features/library";
import { NO_FOLDER, useFolderName } from "#app/features/settings/hooks/use-folder-name";

/** The folder new videos go to: a field that opens the folder tree. */
export function FolderSelect({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string | null;
  onChange: (folderId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const name = useFolderName(value);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          className={cn(fieldSurface, "flex h-9 w-full items-center gap-2 px-2.75 text-left text-sm")}
        >
          <span className="min-w-0 flex-1 truncate">{name ?? NO_FOLDER}</span>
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
