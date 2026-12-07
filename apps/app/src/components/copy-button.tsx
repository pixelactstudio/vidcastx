import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import { errorMessage } from "#app/lib/api-error";

const COPIED_FLASH_MS = 1500;

/** Copies `value` to the clipboard. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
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

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        void copy();
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}
