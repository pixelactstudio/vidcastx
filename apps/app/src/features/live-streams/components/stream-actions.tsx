import { useState } from "react";
import { DotsHorizontal, PlayCircle, SlashCircle01, Square, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import { useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";
import { StreamConfirmDialog } from "#app/features/live-streams/components/stream-confirm-dialog";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";

/** Enable, disable, end now and delete, in a menu: owners and admins only, as on the API. */
export function StreamActions({ stream }: { stream: LiveStream }) {
  const enable = useLiveStreamAction(stream.id, "enable");
  const [confirming, setConfirming] = useState<ConfirmableAction | null>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Stream actions" />}>
          <DotsHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {isLiveStatus(stream.status) ? (
            <DropdownMenuItem
              onClick={() => {
                setConfirming("complete");
              }}
            >
              <Square />
              End now
            </DropdownMenuItem>
          ) : null}
          {stream.status === "disabled" ? (
            <DropdownMenuItem
              disabled={enable.isPending}
              onClick={() => {
                enable.mutate();
              }}
            >
              <PlayCircle />
              Enable
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => {
                setConfirming("disable");
              }}
            >
              <SlashCircle01 />
              Disable
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setConfirming("delete");
            }}
          >
            <Trash01 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <StreamConfirmDialog
        stream={stream}
        action={confirming}
        onClose={() => {
          setConfirming(null);
        }}
      />
    </>
  );
}
