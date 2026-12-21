import { useEffect } from "react";
import { Lock } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";

import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { HoldReasonSchema } from "#app/features/settings/validator/data-settings-schema";

interface HoldReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What is about to be held, such as a video's title or "12 videos". */
  target: string;
  /** Resolves when held; the dialog closes. Rejections keep it open. */
  onPlace: (reason: string) => Promise<unknown>;
}

/** Asks why before a legal hold is placed. */
export function HoldReasonDialog({ open, onOpenChange, target, onPlace }: HoldReasonDialogProps) {
  const form = useAppForm({
    defaultValues: { reason: "" },
    validators: { onSubmit: HoldReasonSchema },
    onSubmit: async ({ value }) => {
      try {
        await onPlace(value.reason.trim());
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("legal hold failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={Lock}>
          <DialogTitle>Place a legal hold</DialogTitle>
          <DialogDescription>{target} cannot be deleted for good until an owner lifts the hold.</DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="reason">
            {(field) => <field.TextField label="Reason" placeholder="Case 2026-114" autoFocus />}
          </form.AppField>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Placing...">Place hold</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
