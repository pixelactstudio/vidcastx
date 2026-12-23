import { useState } from "react";
import { Eye, EyeOff } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Label } from "@vidcastx/ui/components/label";
import { cn } from "@vidcastx/ui/lib/utils";

import { CopyButton } from "#app/components/copy-button";

interface CopyFieldProps {
  id: string;
  label: string;
  value: string;
  /** A secret gets a button that shows and hides it, and starts as said. */
  secret?: "visible" | "hidden";
  /** A line of help under the field. */
  description?: string;
  /** For the whole field, e.g. to set the label beside it. */
  className?: string;
}

/** A read-only machine value (ID, key, URL) in mono, with a copy button inside the field. */
export function CopyField({ id, label, value, secret, description, className }: CopyFieldProps) {
  const [hidden, setHidden] = useState(secret === "hidden");
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="bg-secondary border-border focus-within:border-brand focus-within:ring-brand flex h-9 items-center gap-1 rounded-md border pr-1 pl-3 focus-within:ring-1 focus-within:ring-inset pointer-coarse:h-11">
        <input
          id={id}
          type={hidden ? "password" : "text"}
          readOnly
          value={value}
          aria-describedby={description ? `${id}-description` : undefined}
          className="text-foreground min-w-0 flex-1 truncate bg-transparent font-mono text-sm outline-none"
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        {secret ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={hidden ? "Show" : "Hide"}
            onClick={() => {
              setHidden(!hidden);
            }}
          >
            {hidden ? <Eye /> : <EyeOff />}
          </Button>
        ) : null}
        <CopyButton value={value} iconOnly />
      </div>
      {description ? (
        <p id={`${id}-description`} className="text-muted-foreground text-xs">
          {description}
        </p>
      ) : null}
    </div>
  );
}
