import { useEffect } from "react";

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
import { ChildOrganizationSchema } from "#app/features/organizations/validator/organization-schema";

interface ChildOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when saved; the dialog closes. Rejections keep it open. */
  onSave: (name: string) => Promise<unknown>;
  /** Renaming instead of creating: the current name. */
  renaming?: string;
  /** The organization the child belongs to, named when creating one. */
  parentName: string;
}

/** Names a new child organization, or renames one (MKT-21). */
export function ChildOrganizationDialog({
  open,
  onOpenChange,
  onSave,
  renaming,
  parentName,
}: ChildOrganizationDialogProps) {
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

  const creatingNew = renaming === undefined;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{creatingNew ? "New child organization" : `Rename ${renaming}`}</DialogTitle>
          <DialogDescription>
            {creatingNew
              ? `It has its own library, members, keys and settings. You become its owner, and the owners and admins of ${parentName} manage it too.`
              : "Only the name changes. The slug stays."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="Summer school 2027" autoFocus />}
          </form.AppField>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              {creatingNew ? (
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
