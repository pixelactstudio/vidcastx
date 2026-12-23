import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { ReactNode, Ref } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film01, Flag01, RefreshCcw01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoDetail } from "#app/features/videos/types";
import { AppPlayer } from "#app/components/app-player";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ProgressRing } from "#app/components/progress-ring";
import { useActiveOrg } from "#app/features/organizations";
import { useRetryVideo } from "#app/features/videos/api/video-mutations";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { STATUS_LABELS } from "#app/features/videos/utils/video-status";

interface VideoPlayerPanelProps {
  video: VideoDetail;
  handle: Ref<VidcastxPlayerHandle>;
  onTimeUpdate: (seconds: number) => void;
  /** Park the playhead here (seconds) when the player loads. */
  startAt?: number;
  /** Retrying a failed video needs an owner or admin. */
  canManage: boolean;
}

/** The poster under a scrim, with a word on why nothing plays. */
function PosterNotice({ video, children }: { video: VideoDetail; children: ReactNode }) {
  return (
    <div className="bg-media-placeholder relative aspect-video overflow-hidden rounded-lg">
      {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" className="size-full object-cover" /> : null}
      <div className="bg-media-scrim text-media-fg absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-6 text-center text-sm">
        {children}
      </div>
    </div>
  );
}

function FailedNotice({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const retry = useRetryVideo(video.id);
  return (
    <ErrorState
      title="Processing failed"
      error={new Error(video.failureReason ?? "The video could not be processed.")}
      action={
        canManage ? (
          <Button
            variant="outline"
            disabled={retry.isPending}
            onClick={() => {
              retry.mutate();
            }}
          >
            <RefreshCcw01 />
            Retry
          </Button>
        ) : undefined
      }
    />
  );
}

/** Why there is nothing to play yet. */
function NotPlayable({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  if (video.status === "failed") return <FailedNotice video={video} canManage={canManage} />;
  if (video.status === "processing") {
    const percent = video.progress ?? 0;
    return (
      <PosterNotice video={video}>
        <ProgressRing className="size-7 border-2" />
        <span
          role="progressbar"
          aria-label="Processing"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="font-medium"
        >
          Processing{video.progress === null ? "" : ` · ${String(percent)}%`}
        </span>
        <span className="bg-player-track absolute inset-x-0 bottom-0 h-1">
          <span className="bg-player-progress block h-full" style={{ width: `${String(percent)}%` }} />
        </span>
      </PosterNotice>
    );
  }
  return (
    <EmptyState
      icon={Film01}
      title="Not ready to play"
      description={
        video.status === "draft"
          ? "The upload was not completed, so there is nothing to play yet."
          : `${STATUS_LABELS[video.status]}. It will be playable here as soon as it is processed.`
      }
    >
      <VideoStatusBadge status={video.status} />
    </EmptyState>
  );
}

function SignedPlayer({ video, handle, onTimeUpdate, startAt }: VideoPlayerPanelProps) {
  const { id: orgId } = useActiveOrg();
  const token = useQuery(playbackTokenQueryOptions(orgId, video.id, true));

  if (token.isPending) return <Skeleton className="aspect-video w-full rounded-lg" />;
  if (token.isError) {
    return (
      <ErrorState
        title="Could not authorize playback"
        error={token.error}
        onRetry={() => {
          void token.refetch();
        }}
      />
    );
  }
  return (
    <AppPlayer
      playbackId={video.playbackId}
      token={token.data.token}
      handle={handle}
      onTimeUpdate={onTimeUpdate}
      startAt={startAt}
      countViews={false}
    />
  );
}

/** The player, or the reason there is nothing to play. A long video plays while its last renditions are made. */
export function VideoPlayerPanel(props: VideoPlayerPanelProps) {
  const { video, handle, onTimeUpdate, startAt, canManage } = props;
  if (video.deletedAt) {
    return (
      <PosterNotice video={video}>
        <Trash01 aria-hidden className="size-6" />
        <span className="font-semibold">In the trash</span>
        <span className="opacity-80">Restore the video to play it.</span>
      </PosterNotice>
    );
  }
  if (video.takenDownAt) {
    return (
      <PosterNotice video={video}>
        <Flag01 aria-hidden className="size-6" />
        <span className="font-semibold">Playback is off</span>
        <span className="opacity-80">It plays nowhere until playback is restored.</span>
      </PosterNotice>
    );
  }
  if (!video.playbackUrl) return <NotPlayable video={video} canManage={canManage} />;
  return (
    <div className="overflow-hidden rounded-lg">
      {video.playbackPolicy === "signed" ? (
        <SignedPlayer {...props} />
      ) : (
        <AppPlayer
          playbackId={video.playbackId}
          handle={handle}
          onTimeUpdate={onTimeUpdate}
          startAt={startAt}
          countViews={false}
        />
      )}
    </div>
  );
}
