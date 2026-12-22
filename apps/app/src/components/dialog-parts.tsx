import { Button } from "@vidcastx/ui/components/button";
import { DialogClose } from "@vidcastx/ui/components/dialog";

/** Closes the dialog without saving; goes before the submit button in a dialog's footer. */
export function DialogCancel() {
  return <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>;
}
