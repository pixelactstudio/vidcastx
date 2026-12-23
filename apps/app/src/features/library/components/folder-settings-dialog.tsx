import { useQuery } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { FolderSettingsSource } from "#app/features/library/utils/folder-settings";
import { DialogCancel } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { FolderGlyph } from "#app/components/folder";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateFolder } from "#app/features/library/api/folder-mutations";
import { buildFolderPatch, settingsFromFolder } from "#app/features/library/utils/folder-settings";
import { FOLDER_COLORS, FolderSettingsSchema } from "#app/features/library/validator/library-schema";
import { useActiveOrg } from "#app/features/organizations";
import { folderQueryOptions } from "#app/lib/folder-query";

interface FolderSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
}

function ColorSwatches({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
      {FOLDER_COLORS.map((color) => {
        const checked = color.value.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={color.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={color.label}
            title={color.label}
            onClick={() => {
              onChange(color.value);
            }}
            className={cn(
              "border-border focus-visible:ring-ring flex size-10 items-center justify-center rounded-md border outline-none focus-visible:ring-2 pointer-coarse:size-11",
              checked && "border-brand ring-brand ring-1",
            )}
          >
            <FolderGlyph color={color.value} />
          </button>
        );
      })}
    </div>
  );
}

function SettingsForm({ folder, onDone }: { folder: FolderSettingsSource & { id: string }; onDone: () => void }) {
  const update = useUpdateFolder(folder.id, "Folder settings saved");
  const form = useAppForm({
    defaultValues: settingsFromFolder(folder),
    validators: { onSubmit: FolderSettingsSchema },
    onSubmit: async ({ value }) => {
      const patch = buildFolderPatch(folder, value);
      if (Object.keys(patch).length === 0) {
        onDone();
        return;
      }
      try {
        await update.mutateAsync(patch);
        onDone();
      } catch (error) {
        // useUpdateFolder already logged the failure and showed a toast; stay open so it can be retried.
        console.error("folder settings submit failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="name">{(field) => <field.TextField label="Name" />}</form.AppField>
      <form.AppField name="description">
        {(field) => (
          <field.TextField
            label="Description"
            multiline
            placeholder="What goes in this folder?"
            description="Up to 280 characters."
          />
        )}
      </form.AppField>
      <form.Field name="color">
        {(field) => (
          <Field>
            <FieldLabel>Color</FieldLabel>
            <ColorSwatches value={field.state.value} onChange={field.handleChange} />
          </Field>
        )}
      </form.Field>
      <form.Field name="defaultVideoPrivate">
        {(field) => (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="folder-default-private">New videos start private</FieldLabel>
              <FieldDescription className="text-sm">
                Videos uploaded here need a signed playback token until they are made public.
              </FieldDescription>
            </FieldContent>
            <Switch
              id="folder-default-private"
              checked={field.state.value}
              onCheckedChange={(checked) => {
                field.handleChange(checked);
              }}
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="pinned">
        {(field) => (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="folder-pinned">Pin to the top</FieldLabel>
              <FieldDescription className="text-sm">
                Pinned folders come first in the folder they are in.
              </FieldDescription>
            </FieldContent>
            <Switch
              id="folder-pinned"
              checked={field.state.value}
              onCheckedChange={(checked) => {
                field.handleChange(checked);
              }}
            />
          </Field>
        )}
      </form.Field>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Saving...">Save settings</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** Every setting of a folder, read from the API when it opens (the listing does not carry them all). */
export function FolderSettingsDialog({ open, onOpenChange, folderId }: FolderSettingsDialogProps) {
  const { id: orgId } = useActiveOrg();
  const folder = useQuery(folderQueryOptions(orgId, folderId, open));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Folder settings</DialogTitle>
          <DialogDescription>How the folder looks, and what new videos in it start as.</DialogDescription>
        </DialogHeader>
        {folder.isPending ? <Skeleton className="h-72 w-full" /> : null}
        {folder.isLoadingError ? (
          <ErrorState
            title="Could not load the folder"
            error={folder.error}
            onRetry={() => {
              void folder.refetch();
            }}
          />
        ) : null}
        {folder.data ? (
          <SettingsForm
            key={String(new Date(folder.data.updatedAt).getTime())}
            folder={folder.data}
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
