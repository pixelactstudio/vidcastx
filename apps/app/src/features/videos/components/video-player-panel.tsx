import type { Ref } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoPlayerHandle } from "#app/features/player";
import type { VideoDetail } from "#app/features/videos/types";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useActiveOrg } from "#app/features/organizations";
import { VideoPlayer, withPlaybackToken } from "#app/features/player";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { isInFlight } from "#app/features/videos/utils/video-status";

interface VideoPlayerPanelProps {
  video: VideoDetail;
  handle: Ref<VideoPlayerHandle>;
  onTimeUpdate: (seconds: number) => void;
  /** Park the playhead here (seconds) when the player loads. */
  startAt?: number;
}

function NotPlayable({ video }: { video: VideoDetail }) {
  if (video.status === "failed") {
    return (
      <Alert variant="destructive">
        <AlertTitle>Processing failed</AlertTitle>
        <AlertDescription>{video.failureReason ?? "The video could not be processed."}</AlertDescription>
      </Alert>
    );
  }
  const description = isInFlight(video.status)
    ? "This video is being processed. It will be playable here as soon as it is ready."
    : "The upload was not completed, so there is nothing to play yet.";
  return (
    <div className="flex flex-col gap-3">
      <EmptyState icon={Film} title="Not ready to play" description={description}>
        <VideoStatusBadge status={video.status} />
      </EmptyState>
    </div>
  );
}

function SignedPlayer({
  video,
  playbackUrl,
  handle,
  onTimeUpdate,
  startAt,
}: VideoPlayerPanelProps & { playbackUrl: string }) {
  const { id: orgId } = useActiveOrg();
  const token = useQuery(playbackTokenQueryOptions(orgId, video.id, true));

  if (token.isPending) return <Skeleton className="aspect-video w-full" />;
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
    <VideoPlayer
      src={withPlaybackToken(playbackUrl, token.data.token)}
      poster={video.thumbnailUrl}
      handle={handle}
      onTimeUpdate={onTimeUpdate}
      startAt={startAt}
    />
  );
}

/** The player, or the reason there is nothing to play yet. */
export function VideoPlayerPanel(props: VideoPlayerPanelProps) {
  const { video, handle, onTimeUpdate, startAt } = props;
  if (video.status !== "ready" || !video.playbackUrl) return <NotPlayable video={video} />;
  if (video.playbackPolicy === "signed") return <SignedPlayer {...props} playbackUrl={video.playbackUrl} />;
  return (
    <VideoPlayer
      src={video.playbackUrl}
      poster={video.thumbnailUrl}
      handle={handle}
      onTimeUpdate={onTimeUpdate}
      startAt={startAt}
    />
  );
}
