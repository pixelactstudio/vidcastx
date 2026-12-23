import { Check, Copy } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import { useCopy } from "#app/lib/use-copy";

/** Copies `value` to the clipboard. */
export function CopyButton({
  value,
  label = "Copy",
  iconOnly = false,
  size = "sm",
}: {
  value: string;
  label?: string;
  /** A bare icon button, for inside a copy field. */
  iconOnly?: boolean;
  size?: "sm" | "default";
}) {
  const { copied, copy } = useCopy();

  if (iconOnly) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={copied ? "Copied" : label}
        className="text-quaternary"
        onClick={() => {
          void copy(value);
        }}
      >
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      onClick={() => {
        void copy(value);
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}
