import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, DotsVertical, Download01, Globe01, Lock01, Pin01, Pin02 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { BulkAction } from "#app/features/library/api/bulk-mutations";
import type { LibraryVideo } from "#app/features/library/types";
import type { Selection } from "#app/lib/use-selection";
import { BulkBar } from "#app/components/bulk-bar";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useBulkVideoAction } from "#app/features/library/api/bulk-mutations";
import { MoveDialog } from "#app/features/library/components/move-dialog";
import { countLabel } from "#app/features/library/utils/browse";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { AddVideosToPlaylistSubmenu } from "#app/features/playlists";
import { useDownloadVideos } from "#app/features/videos";
import { trashRetentionDays } from "#app/lib/trash";

interface BulkActionBarProps {
  /** The videos on screen; the selection names some of them. */
  videos: readonly Pick<LibraryVideo, "id" | "folderId">[];
  selection: Selection;
  canManage: boolean;
  /** The folder the selected videos are shown in, where the move picker starts. */
  folderId: string | null;
}

function TrashSelectedDialog({
  count,
  pending,
  onOpenChange,
  onConfirm,
}: {
  count: number;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title={`Move ${countLabel(count, "video")} to the trash?`}
      description={`They stop playing right away. You can restore them from the trash for ${String(trashRetentionDays(settings.data))} days.`}
      confirmLabel="Move to trash"
      destructive
      pending={pending}
      onConfirm={onConfirm}
    />
  );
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
    <BulkBar count={selection.count} pending={busy} onClear={selection.clear}>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => {
          setMoving(true);
        }}
      >
        Move
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" className="max-md:hidden" disabled={busy} />}>
          Visibility
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <DropdownMenuItem
            onClick={() => {
              run({ kind: "visibility", visibility: "public" });
            }}
          >
            <DropdownMenuItemText title="Public" description="Anyone with the link" />
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              run({ kind: "visibility", visibility: "private" });
            }}
          >
            <DropdownMenuItemText title="Private" description="Needs a signed link" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="outline"
        className="max-md:hidden"
        disabled={busy}
        onClick={() => {
          run({ kind: "pin", pinned: true });
        }}
      >
        Pin
      </Button>
      <Button
        variant="outline"
        className="max-md:hidden"
        disabled={busy}
        onClick={() => {
          run({ kind: "pin", pinned: false });
        }}
      >
        Unpin
      </Button>
      {canManage ? (
        <Button
          variant="destructive-outline"
          disabled={busy}
          onClick={() => {
            setTrashing(true);
          }}
        >
          <span className="max-md:hidden">Move to trash</span>
          <span className="md:hidden">Trash</span>
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" disabled={busy} aria-label="More actions" />}
        >
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          <DropdownMenuItem
            className="md:hidden"
            onClick={() => {
              run({ kind: "pin", pinned: true });
            }}
          >
            <Pin01 />
            Pin to the top
          </DropdownMenuItem>
          <DropdownMenuItem
            className="md:hidden"
            onClick={() => {
              run({ kind: "pin", pinned: false });
            }}
          >
            <Pin02 />
            Unpin
          </DropdownMenuItem>
          <DropdownMenuItem
            className="md:hidden"
            onClick={() => {
              run({ kind: "visibility", visibility: "public" });
            }}
          >
            <Globe01 />
            Make public
          </DropdownMenuItem>
          <DropdownMenuItem
            className="md:hidden"
            onClick={() => {
              run({ kind: "visibility", visibility: "private" });
            }}
          >
            <Lock01 />
            Make private
          </DropdownMenuItem>
          <AddVideosToPlaylistSubmenu videoIds={selection.ids} onAdded={selection.clear} />
          <DropdownMenuItem
            onClick={() => {
              download.mutate(selection.ids);
            }}
          >
            <Download01 />
            Download
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <MoveDialog
        open={moving}
        onOpenChange={setMoving}
        title={`Move ${countLabel(selection.count, "video")}`}
        description="Open the folder they should go to."
        currentFolderId={folderId}
        pending={bulk.isPending}
        onMove={(target) => {
          run({ kind: "move", folderId: target }, () => {
            setMoving(false);
          });
        }}
      />
      {trashing ? (
        <TrashSelectedDialog
          count={selection.count}
          pending={bulk.isPending}
          onOpenChange={setTrashing}
          onConfirm={() => {
            run({ kind: "trash" }, () => {
              setTrashing(false);
            });
          }}
        />
      ) : null}
    </BulkBar>
  );
}
