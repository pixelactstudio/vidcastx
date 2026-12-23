import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMatch, useNavigate } from "@tanstack/react-router";

import type { UploadSource } from "#app/features/library";
import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import type { ShortcutId } from "#app/features/shell/utils/shortcuts";
import { NewFolderDialog, UploadDialog } from "#app/features/library";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { CommandPalette } from "#app/features/shell/components/command-palette";
import { ShortcutsDialog } from "#app/features/shell/components/shortcuts-dialog";
import { CreateActionsContext } from "#app/features/shell/context/create-actions-context";
import { useShortcuts } from "#app/features/shell/hooks/use-shortcuts";
import { folderQueryOptions } from "#app/lib/folder-query";

/** What each "create" shortcut starts. */
const START = {
  upload: (actions) => {
    actions.upload("file");
  },
  import: (actions) => {
    actions.upload("url");
  },
  folder: (actions) => {
    actions.newFolder();
  },
  live: (actions) => {
    actions.newLiveStream();
  },
} as const satisfies Partial<Record<ShortcutId, (actions: CreateActions) => void>>;

const PAGES = {
  home: "/home",
  library: "/library",
  search: "/search",
  "api-keys": "/developers/api-keys",
} as const satisfies Partial<Record<ShortcutId, string>>;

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
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  // What the folder's own upload button starts with.
  const folder = useQuery(folderQueryOptions(orgId, folderId ?? "", canEdit && folderId !== null));
  const visibility = folder.data?.defaultVideoPrivate === false ? "public" : "private";
  const [upload, setUpload] = useState<{ open: boolean; source: UploadSource; visibility: "private" | "public" }>({
    open: false,
    source: "file",
    visibility: "private",
  });
  const [folderOpen, setFolderOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const actions = useMemo<CreateActions>(
    () => ({
      upload: (source = "file") => {
        setUpload({ open: true, source, visibility });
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
    [navigate, visibility],
  );

  function runShortcut(id: ShortcutId) {
    switch (id) {
      case "upload":
      case "import":
      case "folder":
      case "live": {
        // Viewers only watch (MKT-16).
        if (canEdit) START[id](actions);
        return;
      }
      case "help": {
        setShortcutsOpen(true);
        return;
      }
      case "home":
      case "library":
      case "search":
      case "api-keys": {
        void navigate({ to: PAGES[id] });
      }
    }
  }
  useShortcuts(runShortcut, () => {
    setPaletteOpen((open) => !open);
  });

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
        defaultVisibility={upload.visibility}
      />
      <NewFolderDialog open={folderOpen} onOpenChange={setFolderOpen} parentId={folderId} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={actions} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </CreateActionsContext>
  );
}
