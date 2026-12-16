import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { useMatch, useNavigate } from "@tanstack/react-router";

import type { UploadSource } from "#app/features/library";
import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { NewFolderDialog, UploadDialog } from "#app/features/library";
import { CommandPalette } from "#app/features/shell/components/command-palette";
import { CreateActionsContext } from "#app/features/shell/context/create-actions-context";
import { isPaletteShortcut } from "#app/features/shell/utils/shortcuts";

/**
 * Owns the app-wide "create" dialogs and the command palette, so any screen can start an upload, an
 * import, a folder or a live stream. New things land in the library folder on screen, if any.
 */
export function CreateActionsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const libraryFolder = useMatch({
    from: "/_authenticated/_app/library",
    shouldThrow: false,
    select: (match) => match.search.folder ?? null,
  });
  const folderId = libraryFolder ?? null;
  const [upload, setUpload] = useState<{ open: boolean; source: UploadSource }>({ open: false, source: "file" });
  const [folderOpen, setFolderOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const actions = useMemo<CreateActions>(
    () => ({
      upload: (source = "file") => {
        setUpload({ open: true, source });
      },
      newFolder: () => {
        setFolderOpen(true);
      },
      newLiveStream: () => {
        void navigate({ to: "/live/streams", search: { create: true } });
      },
      openCommandPalette: () => {
        setPaletteOpen(true);
      },
    }),
    [navigate],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setPaletteOpen((open) => !open);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <CreateActionsContext value={actions}>
      {children}
      <UploadDialog
        open={upload.open}
        onOpenChange={(open) => {
          setUpload((current) => ({ ...current, open }));
        }}
        folderId={folderId}
        initialSource={upload.source}
      />
      <NewFolderDialog open={folderOpen} onOpenChange={setFolderOpen} parentId={folderId} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={actions} />
    </CreateActionsContext>
  );
}
