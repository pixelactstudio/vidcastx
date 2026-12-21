import { useEffect } from "react";

import { Network } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { ChildOrganizationSchema } from "#app/features/organizations/validator/organization-schema";

interface ChildOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when saved; the dialog closes. Rejections keep it open. */
  onSave: (name: string) => Promise<unknown>;
  /** Renaming instead of creating: the current name. */
  renaming?: string;
}

/** Names a new child organization, or renames one (MKT-21). */
export function ChildOrganizationDialog({ open, onOpenChange, onSave, renaming }: ChildOrganizationDialogProps) {
  const initialName = renaming ?? "";
  const form = useAppForm({
    defaultValues: { name: initialName },
    validators: { onSubmit: ChildOrganizationSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSave(value.name.trim());
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("child organization save failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ name: initialName });
  }, [open, form, initialName]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={Network}>
          <DialogTitle>
            {renaming === undefined ? "Create a child organization" : "Rename the organization"}
          </DialogTitle>
          <DialogDescription>
            {renaming === undefined
              ? "It has its own library, members, keys and settings. You become its owner; this organization's owners and admins manage it too."
              : "Only the name changes."}
          </DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="Acme Europe" autoFocus />}
          </form.AppField>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              {renaming === undefined ? (
                <form.SubmitButton pendingLabel="Creating...">Create organization</form.SubmitButton>
              ) : (
                <form.SubmitButton pendingLabel="Saving...">Rename</form.SubmitButton>
              )}
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
