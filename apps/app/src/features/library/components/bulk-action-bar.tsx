import { useState } from "react";
import { ChevronDown, Download, Eye, FolderInput, ListPlus, Pin, PinOff, Trash2 } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { BulkAction } from "#app/features/library/api/bulk-mutations";
import type { Selection } from "#app/features/library/hooks/use-selection";
import type { LibraryVideo } from "#app/features/library/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useBulkVideoAction } from "#app/features/library/api/bulk-mutations";
import { MoveDialog } from "#app/features/library/components/move-dialog";
import { SelectionBar, SelectionBarButton } from "#app/features/library/components/selection-bar";
import { countLabel } from "#app/features/library/utils/browse";
import { AddVideosToPlaylistMenu } from "#app/features/playlists";
import { useDownloadVideos } from "#app/features/videos";

interface BulkActionBarProps {
  /** The videos on screen; the selection names some of them. */
  videos: readonly Pick<LibraryVideo, "id" | "folderId">[];
  selection: Selection;
  canManage: boolean;
  /** The folder the selected videos are shown in, where the move picker starts. */
  folderId: string | null;
}

/** Floats at the bottom while videos are selected: move, change visibility, pin or trash them all at once. */
export function BulkActionBar({ videos, selection, canManage, folderId }: BulkActionBarProps) {
  const bulk = useBulkVideoAction();
  const download = useDownloadVideos();
  const busy = bulk.isPending || download.isPending;
  const [moving, setMoving] = useState(false);
  const [trashing, setTrashing] = useState(false);

  const run = (action: BulkAction, onDone?: () => void) => {
    bulk.mutate(
      { videoIds: selection.ids, action, folders: new Map(videos.map((video) => [video.id, video.folderId])) },
      {
        onSuccess: () => {
          selection.clear();
          onDone?.();
        },
      },
    );
  };

  return (
    <SelectionBar count={selection.count} pending={busy} onClear={selection.clear}>
      <SelectionBarButton
        disabled={busy}
        onClick={() => {
          setMoving(true);
        }}
      >
        <FolderInput />
        Move
      </SelectionBarButton>
      <AddVideosToPlaylistMenu
        videoIds={selection.ids}
        onAdded={selection.clear}
        trigger={
          <SelectionBarButton disabled={busy}>
            <ListPlus />
            Add to playlist
          </SelectionBarButton>
        }
      />
      <SelectionBarButton
        disabled={busy}
        onClick={() => {
          download.mutate(selection.ids);
        }}
      >
        <Download />
        Download
      </SelectionBarButton>
      <DropdownMenu>
        <DropdownMenuTrigger render={<SelectionBarButton disabled={busy} />}>
          <Eye />
          Visibility
          <ChevronDown className="opacity-70" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top" className="min-w-52">
          <DropdownMenuItem
            onClick={() => {
              run({ kind: "visibility", visibility: "public" });
            }}
          >
            Public (anyone with the link)
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              run({ kind: "visibility", visibility: "private" });
            }}
          >
            Private (signed playback)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SelectionBarButton
        disabled={busy}
        onClick={() => {
          run({ kind: "pin", pinned: true });
        }}
      >
        <Pin />
        Pin
      </SelectionBarButton>
      <SelectionBarButton
        disabled={busy}
        onClick={() => {
          run({ kind: "pin", pinned: false });
        }}
      >
        <PinOff />
        Unpin
      </SelectionBarButton>
      {canManage ? (
        <SelectionBarButton
          className="hover:text-red-300"
          disabled={busy}
          onClick={() => {
            setTrashing(true);
          }}
        >
          <Trash2 />
          Trash
        </SelectionBarButton>
      ) : null}

      <MoveDialog
        open={moving}
        onOpenChange={setMoving}
        title={`Move ${countLabel(selection.count, "video")}`}
        description="Open the folder they should go to, then choose Move here."
        currentFolderId={folderId}
        pending={bulk.isPending}
        onMove={(target) => {
          run({ kind: "move", folderId: target }, () => {
            setMoving(false);
          });
        }}
      />
      <ConfirmDialog
        open={trashing}
        onOpenChange={setTrashing}
        title={`Move ${countLabel(selection.count, "video")} to the trash?`}
        description="They stop playing right away. You can restore them from the trash."
        confirmLabel="Move to trash"
        destructive
        pending={bulk.isPending}
        onConfirm={() => {
          run({ kind: "trash" }, () => {
            setTrashing(false);
          });
        }}
      />
    </SelectionBar>
  );
}
