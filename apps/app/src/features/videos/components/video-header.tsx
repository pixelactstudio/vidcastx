import type { ReactNode } from "react";
import { useState } from "react";
import {
  DotsHorizontal,
  Download01,
  Flag01,
  FolderDownload,
  LinkExternal01,
  Pin01,
  Pin02,
  Share07,
  Trash01,
} from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { VideoDetail } from "#app/features/videos/types";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { CopyButton } from "#app/components/copy-button";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { env } from "#app/env";
import { useDownloadVideos } from "#app/features/videos/api/download-videos";
import { usePinVideo } from "#app/features/videos/api/video-mutations";
import { TakedownDialog } from "#app/features/videos/components/takedown-dialog";
import { TrashVideoDialog } from "#app/features/videos/components/trash-video-dialog";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { REVIEW_STATUS_LABELS } from "#app/features/videos/utils/review";
import { renditionSummary } from "#app/features/videos/utils/video-facts";
import { formatDuration } from "#app/lib/format";
import { buildShareLinks } from "#app/lib/share-links";

function StatusBadges({ video, canEdit }: { video: VideoDetail; canEdit: boolean }) {
  return (
    <>
      {video.deletedAt ? (
        <Badge variant="outline">
          <span aria-hidden className="bg-muted-foreground/60 size-1.5 rounded-full" />
          In trash
        </Badge>
      ) : video.takenDownAt ? (
        <Badge variant="outline">
          <span aria-hidden className="bg-status-failed size-1.5 rounded-full" />
          Taken down
        </Badge>
      ) : (
        <VideoStatusBadge status={video.status} />
      )}
      {video.reviewStatus ? <Badge variant="outline">{REVIEW_STATUS_LABELS[video.reviewStatus]}</Badge> : null}
      {canEdit ? null : <Badge variant="outline">View only</Badge>}
    </>
  );
}

function Facts({ video }: { video: VideoDetail }) {
  const facts = [
    video.duration === null ? null : formatDuration(video.duration),
    renditionSummary(video.renditions) ?? video.resolution?.replace("x", "×") ?? null,
  ].filter((fact) => fact !== null);
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <span className="bg-secondary flex items-center rounded-md border pl-2">
        <code className="text-secondary-foreground font-mono text-xs">{video.id}</code>
        <CopyButton value={video.id} label="Copy video ID" iconOnly />
      </span>
      {facts.map((fact) => (
        <span key={fact} className="flex gap-2.5">
          <span aria-hidden>·</span>
          {fact}
        </span>
      ))}
      <span className="flex gap-2.5">
        <span aria-hidden>·</span>
        <span>
          Added <LocalDate value={video.createdAt} />
          {video.uploadedBy ? ` by ${video.uploadedBy}` : ""}
        </span>
      </span>
    </div>
  );
}

interface VideoMenuProps {
  video: VideoDetail;
  canManage: boolean;
  onMove: () => void;
  /** The playlists submenu, supplied by the route (it lives in the playlists feature). */
  playlists?: ReactNode;
}

/** Everything else that can be done with the whole video. */
function VideoMenu({ video, canManage, onMove, playlists }: VideoMenuProps) {
  const pin = usePinVideo();
  const download = useDownloadVideos();
  const [dialog, setDialog] = useState<"trash" | "takedown" | null>(null);
  const canDownload = !video.takenDownAt && video.staticRenditions.some((item) => item.status === "ready");

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
          <DotsHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              pin.mutate({ videoId: video.id, pinned: !video.pinned });
            }}
          >
            {video.pinned ? <Pin02 /> : <Pin01 />}
            {video.pinned ? "Unpin" : "Pin to the top"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onMove}>
            <FolderDownload />
            Move to folder
          </DropdownMenuItem>
          {playlists}
          {canDownload ? (
            <DropdownMenuItem
              onClick={() => {
                download.mutate([video.id]);
              }}
            >
              <Download01 />
              Download
            </DropdownMenuItem>
          ) : null}
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              {video.takenDownAt ? null : (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setDialog("takedown");
                  }}
                >
                  <Flag01 />
                  Take down
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setDialog("trash");
                }}
              >
                <Trash01 />
                Move to trash
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <TakedownDialog
        videoId={video.id}
        open={dialog === "takedown"}
        onOpenChange={(open) => {
          setDialog(open ? "takedown" : null);
        }}
      />
      <TrashVideoDialog
        video={video}
        open={dialog === "trash"}
        onOpenChange={(open) => {
          setDialog(open ? "trash" : null);
        }}
      />
    </>
  );
}

interface VideoHeaderProps extends VideoMenuProps {
  crumbs: readonly PageCrumb[];
  canEdit: boolean;
  onShare: () => void;
}

/** The video's name, state and facts, with its watch page, sharing and everything else to the right. */
export function VideoHeader({ video, crumbs, canEdit, canManage, onShare, onMove, playlists }: VideoHeaderProps) {
  const off = Boolean(video.deletedAt) || Boolean(video.takenDownAt);
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  return (
    <PageHeader
      crumbs={crumbs}
      title={video.title}
      badges={<StatusBadges video={video} canEdit={canEdit} />}
      facts={<Facts video={video} />}
      actions={
        <>
          {off ? (
            <Button variant="outline" disabled>
              <LinkExternal01 />
              Watch page
            </Button>
          ) : (
            <a href={watchUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <LinkExternal01 />
              Watch page
            </a>
          )}
          {canEdit ? (
            <Button disabled={off} onClick={onShare}>
              <Share07 />
              Share
            </Button>
          ) : null}
          {canEdit && !video.deletedAt ? (
            <VideoMenu video={video} canManage={canManage} onMove={onMove} playlists={playlists} />
          ) : null}
        </>
      }
    />
  );
}
