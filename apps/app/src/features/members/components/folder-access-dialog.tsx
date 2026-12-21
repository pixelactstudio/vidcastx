import { useEffect } from "react";
import { FolderLock } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Switch } from "@vidcastx/ui/components/switch";

import type { FolderAccessEntry, FolderOption } from "#app/features/members/api/folder-access";
import type { FolderAccessValues } from "#app/features/members/validator/member-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { FolderChecklist } from "#app/features/members/components/folder-checklist";
import { FolderAccessSchema } from "#app/features/members/validator/member-schema";

interface FolderAccessDialogProps {
  /** The member or viewer being edited; null keeps the dialog closed. */
  entry: FolderAccessEntry | null;
  folders: FolderOption[];
  onOpenChange: (open: boolean) => void;
  /** Resolves when saved; the dialog closes. Rejections keep it open. */
  onSave: (values: FolderAccessValues) => Promise<unknown>;
}

function valuesOf(entry: FolderAccessEntry | null): FolderAccessValues {
  return { restricted: entry?.restricted ?? false, folderIds: entry?.folders.map((folder) => folder.id) ?? [] };
}

/** Limits a member or viewer to some folders (and the folders inside them), or gives them the whole library (MKT-16). */
export function FolderAccessDialog({ entry, folders, onOpenChange, onSave }: FolderAccessDialogProps) {
  const form = useAppForm({
    defaultValues: valuesOf(entry),
    validators: { onSubmit: FolderAccessSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSave(value);
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("folder access save failed", error);
      }
    },
  });

  useEffect(() => {
    if (entry) form.reset(valuesOf(entry));
  }, [entry, form]);

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogIconHeader icon={FolderLock}>
          <DialogTitle>Folder access for {entry?.name ?? ""}</DialogTitle>
          <DialogDescription>
            A limited person sees only the chosen folders and the folders inside them. Videos outside any folder stay
            hidden from them.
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
          <form.Field name="restricted">
            {(field) => (
              <Field orientation="horizontal">
                <Switch
                  id="folder-access-restricted"
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
                <FieldContent>
                  <FieldLabel htmlFor="folder-access-restricted">Limit to chosen folders</FieldLabel>
                  <FieldDescription>Off: they see the whole library.</FieldDescription>
                </FieldContent>
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.restricted}>
            {(restricted) =>
              restricted ? (
                <form.Field name="folderIds">
                  {(field) => (
                    <FolderChecklist folders={folders} value={field.state.value} onChange={field.handleChange} />
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving...">Save access</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
