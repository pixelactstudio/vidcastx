import type { ReactNode } from "react";
import {
  Copy01,
  DotsHorizontal,
  Folder,
  LinkExternal01,
  Link01,
  Pin01,
  Pin02,
  RefreshCw01,
  Scissors01,
  Share07,
  SlashCircle01,
  Trash01,
} from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail } from "#app/features/videos/types";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import { useCanEdit, useCanManage } from "#app/features/organizations";
import { usePinVideo } from "#app/features/videos/api/video-mutations";
import { REVIEW_STATUS_LABELS } from "#app/features/videos/utils/review";
import { STATUS_LABELS } from "#app/features/videos/utils/video-status";
import { formatDateTime, formatViews } from "#app/lib/format";
import { buildShareLinks } from "#app/lib/share-links";
import { useCopy } from "#app/lib/use-copy";
import { useHydrated } from "#app/lib/use-hydrated";

/** The dialogs the head opens; the page holds which one is open. */
export type VideoDialog = "share" | "clip" | "replace" | "trash" | "takedown" | "delete" | "move";

function Badges({ video }: { video: VideoDetail }) {
  if (video.deletedAt) return null;
  return (
    <>
      {video.status === "ready" ? null : <StatusBadge status={STATUS_LABELS[video.status]} />}
      {video.takenDownAt ? <StatusBadge status="Taken down" /> : null}
      {video.reviewStatus === "pending" || video.reviewStatus === "changes_requested" ? (
        <StatusBadge status={REVIEW_STATUS_LABELS[video.reviewStatus]} />
      ) : null}
    </>
  );
}

function Facts({ video }: { video: VideoDetail }) {
  const hydrated = useHydrated();
  const scheduled = video.visibility === "private" && video.scheduledAt;
  return (
    <>
      <StatusBadge status={video.visibility === "public" ? "Public" : "Private"} />
      {video.status === "ready" ? (
        <>
          <span className="tabular-nums">{formatViews(video.views)}</span>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <span>
        {scheduled ? (
          <>Publishes {formatDateTime(scheduled, hydrated ? undefined : "UTC")}</>
        ) : (
          <>
            Uploaded <LocalDate value={video.createdAt} />
          </>
        )}
      </span>
    </>
  );
}

interface MoreMenuProps {
  video: VideoDetail;
  onDialog: (dialog: VideoDialog) => void;
  /** The playlists submenu, supplied by the route (it lives in the playlists feature). */
  playlists?: ReactNode;
}

/** Everything else that can be done with the whole video. */
function MoreMenu({ video, onDialog, playlists }: MoreMenuProps) {
  const pin = usePinVideo();
  const manage = useCanManage();
  const { copy } = useCopy();
  const failed = video.status === "failed";
  const off = Boolean(video.takenDownAt);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="icon" aria-label="More actions" className="max-md:size-11" />}
      >
        <DotsHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="md:min-w-52">
        {video.canEdit ? (
          <>
            <DropdownMenuItem
              onClick={() => {
                pin.mutate({ videoId: video.id, pinned: !video.pinned });
              }}
            >
              {video.pinned ? <Pin02 /> : <Pin01 />}
              {video.pinned ? "Unpin" : "Pin to the top"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                onDialog("move");
              }}
            >
              <Folder />
              Move to folder
            </DropdownMenuItem>
          </>
        ) : null}
        {failed ? null : playlists}
        <DropdownMenuItem
          onClick={() => {
            void copy(video.id).then((copied) => {
              if (copied) toast.success("Video ID copied");
            });
          }}
        >
          <Copy01 />
          Copy video ID
        </DropdownMenuItem>
        {video.status === "ready" && !off ? (
          <DropdownMenuItem
            render={
              <a href={buildShareLinks(env.VITE_APP_URL, video.playbackId).watchUrl} target="_blank" rel="noreferrer">
                <LinkExternal01 />
                Open watch page
              </a>
            }
          />
        ) : null}
        {manage && video.status === "ready" ? (
          <>
            <DropdownMenuSeparator />
            {video.sourceDeletedAt ? null : (
              <DropdownMenuItem
                onClick={() => {
                  onDialog("clip");
                }}
              >
                <Scissors01 />
                Make a clip
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onClick={() => {
                onDialog("replace");
              }}
            >
              <RefreshCw01 />
              Replace file
            </DropdownMenuItem>
          </>
        ) : null}
        {manage ? (
          <>
            <DropdownMenuSeparator />
            {off || failed ? null : (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  onDialog("takedown");
                }}
              >
                <SlashCircle01 />
                Take down
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                onDialog("trash");
              }}
            >
              <Trash01 />
              Move to trash
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface VideoHeaderProps extends MoreMenuProps {
  crumbs: readonly PageCrumb[];
  /** Something else waits for an answer: a review, unsaved changes. Share is no longer the main button. */
  waiting: boolean;
  /** Copies the watch page's link; behind signed links there is none to copy, and the share dialog opens. */
  copyable: boolean;
}

/** The video's name, state and facts, with copying, sharing and everything else to the right. */
export function VideoHeader({ video, crumbs, waiting, copyable, onDialog, playlists }: VideoHeaderProps) {
  const teammate = useCanEdit();
  const manage = useCanManage();
  const { copy } = useCopy();
  // A failed video only has its menu, which stays beside the title on a phone too.
  const failed = video.status === "failed" && !video.deletedAt;
  const quiet = waiting || video.status !== "ready" || Boolean(video.takenDownAt) || video.reviewStatus === "pending";

  const actions = video.deletedAt ? (
    manage ? (
      <Button
        variant="destructive-outline"
        className="max-md:h-11 max-md:w-full max-md:text-base"
        onClick={() => {
          onDialog("delete");
        }}
      >
        <Trash01 />
        Delete permanently
      </Button>
    ) : null
  ) : (
    // On a phone Share comes first and takes the width.
    <div className={cn("flex gap-2", !failed && "max-md:w-full max-md:flex-row-reverse")}>
      {teammate ? <MoreMenu video={video} onDialog={onDialog} playlists={playlists} /> : null}
      {video.status === "failed" ? null : (
        <>
          <Button
            variant="outline"
            size="icon"
            className="max-md:size-11"
            aria-label="Copy link"
            onClick={() => {
              if (!copyable) {
                onDialog("share");
                return;
              }
              void copy(buildShareLinks(env.VITE_APP_URL, video.playbackId).watchUrl).then((copied) => {
                if (copied) toast.success("Link copied");
              });
            }}
          >
            <Link01 />
          </Button>
          <Button
            variant={quiet ? "outline" : "default"}
            className="max-md:h-11 max-md:flex-1 max-md:text-base"
            onClick={() => {
              onDialog("share");
            }}
          >
            <Share07 />
            Share
          </Button>
        </>
      )}
    </div>
  );

  return (
    <PageHeader
      crumbs={crumbs}
      title={video.title}
      wrapTitle
      badges={<Badges video={video} />}
      facts={<Facts video={video} />}
      actions={actions}
      inlineActions={failed && teammate}
    />
  );
}
