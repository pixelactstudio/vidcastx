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
  /** A long value takes a second line where it does not fit, instead of being cut off. */
  wrap?: boolean;
}

/** A read-only machine value (ID, key, URL) in mono, with a copy button inside the field. */
export function CopyField({ id, label, value, secret, description, className, wrap = false }: CopyFieldProps) {
  const [hidden, setHidden] = useState(secret === "hidden");
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div
        className={cn(
          "bg-secondary border-border focus-within:border-brand focus-within:ring-brand flex min-h-9 items-center gap-1 rounded-md border pr-1 pl-3 focus-within:ring-1 focus-within:ring-inset pointer-coarse:min-h-11",
          !wrap && "h-9 pointer-coarse:h-11",
        )}
      >
        {wrap ? (
          <textarea
            id={id}
            readOnly
            rows={1}
            value={value}
            aria-describedby={description ? `${id}-description` : undefined}
            className="text-foreground field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-1.5 font-mono text-sm break-all outline-none"
            onFocus={(event) => {
              event.currentTarget.select();
            }}
          />
        ) : (
          <input
            id={id}
            type={hidden ? "password" : "text"}
            readOnly
            value={value}
            aria-describedby={description ? `${id}-description` : undefined}
            className="text-foreground min-w-0 flex-1 truncate bg-transparent font-mono text-sm outline-none"
            onFocus={(event) => {
              const input = event.currentTarget;
              input.select();
              // Selecting scrolls to the end; a long value is read from its start.
              requestAnimationFrame(() => {
                input.scrollLeft = 0;
              });
            }}
          />
        )}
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
