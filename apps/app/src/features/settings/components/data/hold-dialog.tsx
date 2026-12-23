import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { HoldReasonSchema } from "#app/features/settings/validator/data-settings-schema";

/** What a hold is about to cover, and how to place it. */
export interface HoldRequest {
  title: string;
  description: string;
  /** Resolves when held; the dialog then closes. A rejection keeps it open. */
  place: (reason: string) => Promise<unknown>;
}

function ReasonForm({ place, onDone }: { place: HoldRequest["place"]; onDone: () => void }) {
  const form = useAppForm({
    defaultValues: { reason: "" },
    validators: { onSubmit: HoldReasonSchema },
    onSubmit: async ({ value }) => {
      try {
        await place(value.reason.trim());
        onDone();
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("legal hold failed", error);
      }
    },
  });
  return (
    <form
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
  );
}

/** Asks why before a legal hold is placed. */
export function HoldDialog({ request, onClose }: { request: HoldRequest | null; onClose: () => void }) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="sm">
        {request ? (
          <>
            <DialogHeader>
              <DialogTitle>{request.title}</DialogTitle>
              <DialogDescription>{request.description}</DialogDescription>
            </DialogHeader>
            <ReasonForm place={request.place} onDone={onClose} />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
