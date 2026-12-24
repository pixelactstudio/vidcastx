import { Link } from "@tanstack/react-router";
import {
  Check,
  Copy01,
  DotsHorizontal,
  Link01,
  LinkExternal01,
  PlayCircle,
  SlashCircle01,
  Square,
  Trash01,
  VideoRecorder,
} from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import { useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { useCanManage } from "#app/features/organizations";
import { useCopy } from "#app/lib/use-copy";

function watchUrl(stream: LiveStream): string {
  return `${window.location.origin}/v/${stream.playbackId}`;
}

interface StreamActionsProps {
  stream: LiveStream;
  onConfirm: (action: ConfirmableAction) => void;
  /** Under the player on a phone: the main button takes the width, and copying the link is in the menu. */
  phone?: boolean;
}

function StreamMenu({ stream, onConfirm, phone = false }: StreamActionsProps) {
  const canManage = useCanManage();
  const { copy } = useCopy();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="icon" className={phone ? "size-11" : undefined} aria-label="Stream actions" />
        }
      >
        <DotsHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuItem render={<a href={`/v/${stream.playbackId}`} target="_blank" rel="noreferrer" />}>
          <LinkExternal01 />
          Open the watch page
        </DropdownMenuItem>
        {phone ? (
          <DropdownMenuItem
            onClick={() => {
              void copy(watchUrl(stream));
            }}
          >
            <Link01 />
            Copy link
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onClick={() => {
            void copy(stream.id);
          }}
        >
          <Copy01 />
          Copy stream ID
        </DropdownMenuItem>
        {canManage ? (
          <>
            <DropdownMenuSeparator />
            {stream.status === "disabled" ? null : (
              <DropdownMenuItem
                className="items-start"
                onClick={() => {
                  onConfirm("disable");
                }}
              >
                <SlashCircle01 className="mt-0.5" />
                <DropdownMenuItemText title="Disable" description="Refuse encoders until it is enabled" />
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                onConfirm("delete");
              }}
            >
              <Trash01 />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CopyLinkButton({ stream }: { stream: LiveStream }) {
  const { copied, copy } = useCopy();
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={copied ? "Copied" : "Copy link"}
      onClick={() => {
        void copy(watchUrl(stream));
      }}
    >
      {copied ? <Check /> : <Link01 />}
    </Button>
  );
}

/** The one thing to do with the stream as it is: end it, go live, or enable it. Owners and admins only. */
function MainAction({ stream, onConfirm, phone = false }: StreamActionsProps) {
  const canManage = useCanManage();
  const enable = useLiveStreamAction(stream.id, "enable");
  const wide = phone ? "order-first h-11 flex-1" : "";

  if (!canManage) return null;
  if (isLiveStatus(stream.status)) {
    return (
      <Button
        variant="outline"
        className={cn("border-destructive text-destructive hover:text-destructive", wide)}
        onClick={() => {
          onConfirm("complete");
        }}
      >
        <Square />
        End stream
      </Button>
    );
  }
  if (stream.status === "disabled") {
    return (
      <Button
        className={wide}
        disabled={enable.isPending}
        onClick={() => {
          enable.mutate();
        }}
      >
        {enable.isPending ? <Spinner /> : <PlayCircle />}
        Enable
      </Button>
    );
  }
  if (stream.mode !== "standard") return null;
  return (
    <Link
      to="/live/$liveStreamId/broadcast"
      params={{ liveStreamId: stream.id }}
      className={cn(buttonVariants(), wide)}
    >
      <VideoRecorder />
      Go live from the browser
    </Link>
  );
}

export function StreamActions(props: StreamActionsProps) {
  return (
    <>
      <StreamMenu {...props} />
      {props.phone ? null : <CopyLinkButton stream={props.stream} />}
      <MainAction {...props} />
    </>
  );
}
