import type { LucideIcon } from "lucide-react";
import { useEffect } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { FolderNameSchema } from "#app/features/library/validator/library-schema";

interface FolderNameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: LucideIcon;
  title: string;
  description?: string;
  initialName?: string;
  submitLabel: string;
  /** Resolves when the folder was saved; the dialog closes. Rejections keep it open. */
  onSubmit: (name: string) => Promise<unknown>;
}

/** Name prompt shared by "New folder" and "Rename". */
export function FolderNameDialog({
  open,
  onOpenChange,
  icon,
  title,
  description,
  initialName = "",
  submitLabel,
  onSubmit,
}: FolderNameDialogProps) {
  const form = useAppForm({
    defaultValues: { name: initialName },
    validators: { onSubmit: FolderNameSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(value.name);
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so the name can be fixed.
        console.error("folder dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ name: initialName });
  }, [open, initialName, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={icon}>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">{(field) => <field.TextField label="Name" autoFocus />}</form.AppField>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving...">{submitLabel}</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
