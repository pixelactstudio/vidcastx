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
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { FolderSettingsSource } from "#app/features/library/utils/folder-settings";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateFolder } from "#app/features/library/api/folder-mutations";
import { folderQueryOptions } from "#app/features/library/api/library-queries";
import { buildFolderPatch, settingsFromFolder } from "#app/features/library/utils/folder-settings";
import { FOLDER_COLORS, FolderSettingsSchema } from "#app/features/library/validator/library-schema";
import { useActiveOrg } from "#app/features/organizations";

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
              "focus-visible:ring-ring size-7 border-2 border-transparent outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
              checked && "ring-foreground ring-2 ring-offset-2 ring-offset-background",
            )}
            style={{ backgroundColor: color.value }}
          />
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
      <form.Field name="visibility">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="folder-visibility">Folder visibility</FieldLabel>
            <NativeSelect
              id="folder-visibility"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value === "public" ? "public" : "private");
              }}
            >
              <NativeSelectOption value="private">Private</NativeSelectOption>
              <NativeSelectOption value="public">Public</NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
      </form.Field>
      <form.Field name="defaultVideoPrivate">
        {(field) => (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="folder-default-private">New videos start private</FieldLabel>
              <FieldDescription>Videos uploaded here need a signed playback token until made public.</FieldDescription>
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
              <FieldDescription>Pinned folders come first in their parent folder.</FieldDescription>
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
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Folder settings</DialogTitle>
          <DialogDescription>How the folder looks in the library and what new videos in it start as.</DialogDescription>
        </DialogHeader>
        {folder.isPending ? <Skeleton className="h-72 w-full" /> : null}
        {folder.isError ? (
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
