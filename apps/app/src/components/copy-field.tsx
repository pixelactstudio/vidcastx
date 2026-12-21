import { Label } from "@vidcastx/ui/components/label";

import { CopyButton } from "#app/components/copy-button";

interface CopyFieldProps {
  id: string;
  label: string;
  value: string;
}

/** A read-only machine value (ID, key, URL) in Geist Mono, with a copy button inside the field. */
export function CopyField({ id, label, value }: CopyFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="border-input bg-secondary focus-within:border-ring focus-within:ring-ring/20 flex items-center gap-2 rounded-md border py-0.5 pr-0.5 pl-3 focus-within:ring-4">
        <input
          id={id}
          readOnly
          value={value}
          className="text-foreground min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} iconOnly />
      </div>
    </div>
  );
}
