import { useEffect } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { useAppForm } from "#app/components/form/use-app-form";
import { ApiKeyNameSchema } from "#app/features/developers/validator/developers-schema";

interface CreateApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the key exists (or is renamed); the dialog closes. Rejections keep it open. */
  onCreate: (name: string) => Promise<unknown>;
  /** Renaming instead of creating: the key's current name. */
  renaming?: string;
}

export function CreateApiKeyDialog({ open, onOpenChange, onCreate, renaming }: CreateApiKeyDialogProps) {
  const initialName = renaming ?? "";
  const form = useAppForm({
    defaultValues: { name: initialName },
    validators: { onSubmit: ApiKeyNameSchema },
    onSubmit: async ({ value }) => {
      try {
        await onCreate(value.name.trim());
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("create API key dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ name: initialName });
  }, [open, form, initialName]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{renaming === undefined ? "Create an API key" : "Rename the API key"}</DialogTitle>
          <DialogDescription>
            {renaming === undefined
              ? "Keys act as an admin of this organization. Name the key after what will use it."
              : "Only the name changes. The key keeps working wherever it is used."}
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
            {(field) => <field.TextField label="Name" placeholder="CI pipeline" autoFocus />}
          </form.AppField>
          <DialogFooter>
            <form.AppForm>
              {renaming === undefined ? (
                <form.SubmitButton pendingLabel="Creating...">Create key</form.SubmitButton>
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
