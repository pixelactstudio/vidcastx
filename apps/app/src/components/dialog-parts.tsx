import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { DialogClose, DialogHeader } from "@vidcastx/ui/components/dialog";

/** A dialog's title and description beside its icon tile. Every form dialog starts with one. */
export function DialogIconHeader({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 pr-10">
      <span
        aria-hidden
        className="bg-background text-secondary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg border shadow-xs"
      >
        <Icon className="size-5" />
      </span>
      <DialogHeader className="min-w-0 flex-1">{children}</DialogHeader>
    </div>
  );
}

/** Closes the dialog without saving; goes before the submit button in a dialog's footer. */
export function DialogCancel() {
  return <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>;
}
