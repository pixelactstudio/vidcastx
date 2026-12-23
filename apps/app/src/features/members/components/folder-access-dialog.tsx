import type { FolderOption } from "#app/features/members/api/folder-access";
import type { FolderAccessValues } from "#app/features/members/validator/member-schema";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { FolderChecklist } from "#app/features/members/components/folder-checklist";
import { FolderAccessSchema } from "#app/features/members/validator/member-schema";

/** A member or viewer and the folders they are limited to; `restricted: false` is the whole library. */
export interface FolderAccessTarget {
  userId: string;
  name: string;
  restricted: boolean;
  folderIds: string[];
}

interface FolderAccessDialogProps {
  /** The person being edited; null keeps the dialog closed. */
  target: FolderAccessTarget | null;
  folders: FolderOption[];
  onClose: () => void;
  /** Resolves when saved; the dialog closes. Rejections keep it open. */
  onSave: (values: FolderAccessValues) => Promise<unknown>;
}

function AccessForm({
  target,
  folders,
  onClose,
  onSave,
}: Omit<FolderAccessDialogProps, "target"> & { target: FolderAccessTarget }) {
  const form = useAppForm({
    defaultValues: { restricted: target.restricted, folderIds: target.folderIds },
    validators: { onSubmit: FolderAccessSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSave(value);
        onClose();
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("folder access save failed", error);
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
      <DialogBody>
        <form.Field name="restricted">
          {(field) => (
            <RadioCards
              id="folder-access"
              label="Can see"
              value={field.state.value ? "some" : "all"}
              options={[
                { value: "all", label: "Everything", hint: "The whole library." },
                {
                  value: "some",
                  label: "Only some folders",
                  hint: "And the folders inside them. Videos in no folder stay hidden.",
                },
              ]}
              onChange={(chosen) => {
                field.handleChange(chosen === "some");
              }}
            />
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
      </DialogBody>
      <DialogFooter>
        <DialogCancel />
        <form.Subscribe selector={(state) => state.values.restricted && folders.length === 0}>
          {(nothingToChoose) => (
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving..." disabled={nothingToChoose}>
                Save access
              </form.SubmitButton>
            </form.AppForm>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}

/** Limits a member or viewer to some folders, or gives them the whole library (MKT-16). */
export function FolderAccessDialog({ target, folders, onClose, onSave }: FolderAccessDialogProps) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="sm">
        {target ? (
          <>
            <DialogHeader>
              <DialogTitle>Folder access of {target.name}</DialogTitle>
            </DialogHeader>
            <AccessForm target={target} folders={folders} onClose={onClose} onSave={onSave} />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
