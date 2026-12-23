import { useState } from "react";
import { toast } from "sonner";

import { errorMessage } from "#app/lib/api-error";

const COPIED_FLASH_MS = 1500;

/** Copies text to the clipboard; `copied` is true for a moment after it worked. */
export function useCopy() {
  const [copied, setCopied] = useState(false);

  /** False when the clipboard refused; the viewer has been told. */
  async function copy(value: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, COPIED_FLASH_MS);
      return true;
    } catch (error) {
      console.error("could not copy to the clipboard", error);
      toast.error(errorMessage(error, "Could not copy"), { duration: Infinity });
      return false;
    }
  }

  return { copied, copy };
}
