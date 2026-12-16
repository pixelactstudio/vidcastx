import { Input } from "@vidcastx/ui/components/input";
import { Label } from "@vidcastx/ui/components/label";

import { CopyButton } from "#app/components/copy-button";

interface CopyFieldProps {
  id: string;
  label: string;
  value: string;
}

/** A read-only value with a copy button. */
export function CopyField({ id, label, value }: CopyFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <CopyButton value={value} />
      </div>
    </div>
  );
}
