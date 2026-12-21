import { useEffect } from "react";
import { ListVideo } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";

import type { PlaylistBody, PlaylistValues } from "#app/features/playlists/validator/playlist-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { VisibilityField } from "#app/features/playlists/components/playlist-form-fields";
import { playlistBody, PlaylistSchema } from "#app/features/playlists/validator/playlist-schema";

const EMPTY: PlaylistValues = { title: "", description: "", visibility: "private" };

interface CreatePlaylistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the playlist exists; the dialog closes. Rejections keep it open. */
  onCreate: (body: PlaylistBody) => Promise<unknown>;
}

export function CreatePlaylistDialog({ open, onOpenChange, onCreate }: CreatePlaylistDialogProps) {
  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: PlaylistSchema },
    onSubmit: async ({ value }) => {
      try {
        await onCreate(playlistBody(value));
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged it and showed a toast; stay open so it can be retried.
        console.error("create playlist dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset(EMPTY);
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogIconHeader icon={ListVideo}>
          <DialogTitle>Create a playlist</DialogTitle>
          <DialogDescription>An ordered set of videos that plays one after another.</DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="title">{(field) => <field.TextField label="Title" autoFocus />}</form.AppField>
          <form.AppField name="description">
            {(field) => (
              <field.TextField label="Description (optional)" multiline placeholder="What is this playlist about?" />
            )}
          </form.AppField>
          <form.Field name="visibility">
            {(field) => (
              <VisibilityField
                id="playlist-create-visibility"
                value={field.state.value}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Creating...">Create playlist</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
