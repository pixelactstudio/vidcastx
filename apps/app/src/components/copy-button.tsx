import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import { errorMessage } from "#app/lib/api-error";

const COPIED_FLASH_MS = 1500;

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
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, COPIED_FLASH_MS);
    } catch (error) {
      console.error("could not copy to the clipboard", error);
      toast.error(errorMessage(error, "Could not copy"));
    }
  }

  if (iconOnly) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={copied ? "Copied" : label}
        className="text-quaternary"
        onClick={() => {
          void copy();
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
        void copy();
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}
