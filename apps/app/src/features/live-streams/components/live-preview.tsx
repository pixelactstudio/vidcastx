import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { AppPlayer } from "#app/components/app-player";
import { ErrorState } from "#app/components/error-state";
import { livePlaybackTokenQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { useActiveOrg } from "#app/features/organizations";

function SignedPreview({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const token = useQuery(livePlaybackTokenQueryOptions(orgId, stream.id, true));

  if (token.isPending) return <Skeleton className="aspect-video w-full" />;
  if (token.isLoadingError) {
    return (
      <ErrorState
        title="Could not authorize the preview"
        error={token.error}
        onRetry={() => {
          void token.refetch();
        }}
      />
    );
  }
  return <AppPlayer playbackId={stream.playbackId} token={token.data.token} countViews={false} />;
}

/**
 * What viewers see: `@vidcastx/player` in live mode, through the stream's
 * playback ID. It shows its own waiting, reconnecting and ended screens and
 * starts by itself when the stream goes live.
 */
export function LivePreview({ stream }: { stream: LiveStream }) {
  if (stream.playbackPolicy === "signed") return <SignedPreview stream={stream} />;
  return <AppPlayer playbackId={stream.playbackId} countViews={false} />;
}
