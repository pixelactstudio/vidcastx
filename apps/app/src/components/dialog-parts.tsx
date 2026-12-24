import type { ReactNode } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { DialogClose } from "@vidcastx/ui/components/dialog";

/** Closes the dialog without saving; goes before the submit button in a dialog's footer. */
export function DialogCancel({ children = "Cancel", disabled }: { children?: ReactNode; disabled?: boolean }) {
  return (
    <DialogClose disabled={disabled} render={<Button variant="outline" />}>
      {children}
    </DialogClose>
  );
}
